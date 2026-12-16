import { parseMove, parseMoveSequence } from '../cube/MoveNotation.js';
import { SUPPORTED_CUBE_SIZES } from '../utils/constants.js';

/**
 * ScrambleGenerator — generates non-official random-move scrambles per cube size.
 * Rules:
 * - Only legal move stems/widths for the target cube size (with wide turns on 4×4 and 5×5).
 * - No adjacent moves on the same face (including outer + wide variants like R followed by Rw).
 * - On 2×2, no consecutive moves on the same axis.
 * - On 3×3–5×5, no overlapping same-axis layers and no 3 consecutive moves on the same axis.
 */

export const DEFAULT_SCRAMBLE_LENGTHS = Object.freeze({
  2: 9,
  3: 20,
  4: 40,
  5: 60
});

const MODIFIERS = Object.freeze(['', "'", '2']);
const AXIS_GROUPS = Object.freeze({ U: 'UD', D: 'UD', L: 'LR', R: 'LR', F: 'FB', B: 'FB' });
const SIZE_MOVE_STEMS = Object.freeze({
  2: ['U', 'D', 'L', 'R', 'F', 'B'],
  3: ['U', 'D', 'L', 'R', 'F', 'B'],
  4: ['U', 'D', 'L', 'R', 'F', 'B', 'Uw', 'Dw', 'Lw', 'Rw', 'Fw', 'Bw'],
  5: ['U', 'D', 'L', 'R', 'F', 'B', 'Uw', 'Dw', 'Lw', 'Rw', 'Fw', 'Bw', '3Uw', '3Rw', '3Fw']
});

function assertSupportedSize(size) {
  if (!SUPPORTED_CUBE_SIZES.includes(size)) {
    throw new RangeError(`Cube size must be 2, 3, 4, or 5 (received ${size})`);
  }
}

function sampleIndex(length, random) {
  const raw = Number(random());
  const normalized = Number.isFinite(raw) ? Math.min(0.999999999999, Math.max(0, raw)) : 0;
  return Math.floor(normalized * length);
}

class ScrambleGenerator {
  /**
   * Return which axis group a move token or face belongs to.
   * @param {string} moveOrFace
   * @returns {string}
   */
  static getAxisGroup(moveOrFace) {
    if (typeof moveOrFace !== 'string') return '';
    const match = /^\d*([UDLRFB])/.exec(moveOrFace.trim());
    return match ? (AXIS_GROUPS[match[1]] ?? '') : '';
  }

  /**
   * Return the default random-move scramble length for a cube size.
   * @param {number} [size=3]
   * @returns {number}
   */
  static getDefaultLength(size = 3) {
    assertSupportedSize(size);
    return DEFAULT_SCRAMBLE_LENGTHS[size];
  }

  /**
   * Return the legal move pool (tokens) for a cube size.
   * @param {number} [size=3]
   * @returns {string[]}
   */
  static getMovePool(size = 3) {
    assertSupportedSize(size);
    const stems = SIZE_MOVE_STEMS[size];
    const pool = [];
    for (const stem of stems) {
      for (const modifier of MODIFIERS) {
        pool.push(parseMove(`${stem}${modifier}`, size).token);
      }
    }
    return pool;
  }

  /**
   * Generate a random-move scramble string.
   * Supports `generate(length, options)` and `generate({ size, length, random })`.
   * @param {number|Object} [lengthOrOptions=20]
   * @param {Object} [options={}]
   * @returns {string}
   */
  static generate(lengthOrOptions = 20, options = {}) {
    if (typeof lengthOrOptions === 'object' && lengthOrOptions !== null) {
      const { size = 3, length, random } = lengthOrOptions;
      return this.generateForSize(size, { length, random });
    }
    const { size = 3, random = Math.random } = options;
    return this.generateForSize(size, { length: lengthOrOptions, random });
  }

  /**
   * Generate a size-specific non-official random-move scramble with injectable randomness.
   * @param {number} [size=3]
   * @param {{ length?: number, random?: () => number }} [options={}]
   * @returns {string}
   */
  static generateForSize(size = 3, options = {}) {
    assertSupportedSize(size);
    const {
      length = this.getDefaultLength(size),
      random = Math.random
    } = options;

    if (typeof random !== 'function') {
      throw new TypeError('ScrambleGenerator random source must be a function');
    }

    const numericLength = Number(length);
    if (!Number.isFinite(numericLength)) {
      throw new RangeError('Scramble length must be a finite number');
    }
    const targetLength = Math.max(0, Math.floor(numericLength));
    if (targetLength === 0) return '';

    const stemSpecs = SIZE_MOVE_STEMS[size].map(stem => {
      const parsed = parseMove(stem, size);
      return {
        stem: parsed.token,
        face: parsed.face,
        axis: parsed.axis,
        layers: new Set(parsed.layerIndices)
      };
    });

    const moves = [];
    let prevFace = null;
    let prevAxis = null;
    let prevPrevAxis = null;
    let prevLayers = null;

    const maxAttempts = targetLength * 60;
    let attempts = 0;

    while (moves.length < targetLength) {
      if (++attempts > maxAttempts) {
        console.warn(`ScrambleGenerator: exceeded max attempts (${maxAttempts}) for size ${size} length ${targetLength}.`);
        break;
      }

      const candidate = stemSpecs[sampleIndex(stemSpecs.length, random)];
      if (candidate.face === prevFace) continue;

      if (size === 2 && candidate.axis === prevAxis) continue;

      if (candidate.axis === prevAxis) {
        if (candidate.axis === prevPrevAxis) continue;
        if (prevLayers && [...candidate.layers].some(layer => prevLayers.has(layer))) continue;
      }

      const modifier = MODIFIERS[sampleIndex(MODIFIERS.length, random)];
      moves.push(`${candidate.stem}${modifier}`);

      prevPrevAxis = prevAxis;
      prevAxis = candidate.axis;
      prevFace = candidate.face;
      prevLayers = candidate.layers;
    }

    return moves.join(' ');
  }

  /**
   * Build a labeled non-official scramble record for UI and practice flows.
   * @param {number} [size=3]
   * @param {Object} [options={}]
   * @returns {{ size: number, notation: string, moves: string[], length: number, official: boolean, label: string }}
   */
  static createScramble(size = 3, options = {}) {
    const notation = this.generateForSize(size, options);
    const moves = this.parse(notation, size);
    return {
      size,
      notation,
      moves,
      length: moves.length,
      official: false,
      label: 'Non-official random-move scramble'
    };
  }

  /**
   * Validate a string scramble or scramble record against a target cube size.
   * @param {string|string[]|Object} scrambleInput
   * @param {number} targetSize
   * @returns {{ valid: true, moves: string[], notation: string } | { valid: false, error: string }}
   */
  static validateScramble(scrambleInput, targetSize) {
    try {
      assertSupportedSize(targetSize);
      let rawSequence = scrambleInput;

      if (scrambleInput && typeof scrambleInput === 'object' && !Array.isArray(scrambleInput)) {
        if (scrambleInput.size !== targetSize) {
          throw new RangeError(`Scramble size ${scrambleInput.size}×${scrambleInput.size} does not match ${targetSize}×${targetSize} cube`);
        }
        rawSequence = scrambleInput.notation ?? scrambleInput.moves;
      }

      const canonical = parseMoveSequence(rawSequence, targetSize);
      if (canonical.length === 0) {
        throw new Error('Scramble cannot be empty');
      }

      const moves = canonical.map(move => move.token);
      return { valid: true, moves, notation: moves.join(' ') };
    } catch (error) {
      return { valid: false, error: error.message };
    }
  }

  /**
   * Validate and execute a scramble against a logical CubeState, rejecting mismatched sizes.
   * @param {import('../cube/CubeState.js').default} cubeState
   * @param {string|string[]|Object} scrambleInput
   * @returns {string[]} Executed canonical move tokens.
   */
  static applyToState(cubeState, scrambleInput) {
    if (!cubeState || !SUPPORTED_CUBE_SIZES.includes(cubeState.size)) {
      throw new RangeError('Target CubeState must have a supported size (2–5)');
    }
    const validation = this.validateScramble(scrambleInput, cubeState.size);
    if (!validation.valid) {
      throw new RangeError(validation.error);
    }
    cubeState.applyMoves(validation.moves);
    return validation.moves;
  }

  /**
   * Parse a scramble string into an array of move tokens, optionally enforcing size rules.
   * @param {string} scramble
   * @param {number|null} [size=null]
   * @returns {string[]}
   */
  static parse(scramble, size = null) {
    if (typeof scramble !== 'string' || !scramble.trim()) return [];
    if (size !== null) {
      return parseMoveSequence(scramble, size).map(move => move.token);
    }
    return scramble.trim().split(/\s+/).filter(Boolean);
  }
}

export default ScrambleGenerator;
