import { tryParseMove } from '../cube/MoveNotation.js';

const FACES_MAP = {
  U: 'top (Up)',
  D: 'bottom (Down)',
  L: 'left (Left)',
  R: 'right (Right)',
  F: 'front (Front)',
  B: 'back (Back)'
};

const SLICE_MAP = {
  M: 'middle vertical (M)',
  E: 'equatorial horizontal (E)',
  S: 'standing front-back (S)'
};

class MoveTranslator {
  /**
   * Translates standard, wide, inner-layer, and slice move notation into user-friendly instructions.
   * @param {string|Object} move - Move token (e.g. "R", "U'", "F2", "Rw", "2R'", "M").
   * @param {number|null} [size=null] - Optional cube size context.
   * @returns {string} Human-readable instruction.
   */
  static translate(move, size = null) {
    if (!move) return '';
    const token = typeof move === 'object' && typeof move.token === 'string' ? move.token : String(move).trim();
    if (!token) return '';

    const candidateSizes = size ? [size] : [5, 4, 3, 2];
    let parsed = null;
    for (const candidate of candidateSizes) {
      const attempt = tryParseMove(token, candidate);
      if (attempt.valid) {
        parsed = attempt.move;
        break;
      }
    }

    if (!parsed) return token;

    let direction = 'clockwise';
    if (parsed.modifier === "'") {
      direction = 'counterclockwise';
    } else if (parsed.modifier === '2') {
      direction = '180 degrees';
    }

    if (parsed.kind === 'slice') {
      return `Rotate the ${SLICE_MAP[parsed.face]} slice ${direction}`;
    }

    const faceName = FACES_MAP[parsed.face];
    if (parsed.kind === 'wide') {
      return `Rotate the outer ${parsed.width} ${faceName} layers ${direction}`;
    }
    if (parsed.kind === 'inner') {
      return `Rotate inner ${faceName} layer ${parsed.depth} ${direction}`;
    }
    return `Rotate the ${faceName} face ${direction}`;
  }
}

export default MoveTranslator;
