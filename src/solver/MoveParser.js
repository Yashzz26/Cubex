import {
  parseMove,
  parseMoveSequence,
  serializeMoves,
  tryParseMove
} from '../cube/MoveNotation.js';

class MoveParser {
  /**
   * Parses a space-separated algorithm move string into an array of valid canonical move tokens.
   * @param {string} moveStr - The algorithm string (e.g. "R U R' U' F2" or "Rw 2U'").
   * @param {number} [size=3] - Cube size used to validate layer depths and widths.
   * @returns {string[]} An array of valid canonical move tokens.
   */
  static parse(moveStr, size = 3) {
    if (!moveStr || typeof moveStr !== 'string') return [];

    return moveStr
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map(token => tryParseMove(token, size))
      .filter(result => result.valid)
      .map(result => result.move.token);
  }

  /**
   * Strictly parses a move sequence into canonical notation tokens, throwing on invalid/ambiguous tokens.
   * @param {string|string[]} moveInput
   * @param {number} [size=3]
   * @returns {string[]}
   */
  static parseStrict(moveInput, size = 3) {
    return parseMoveSequence(moveInput, size).map(move => move.token);
  }

  /**
   * Strictly parses a move sequence into canonical move objects (axis, layerIndices, signedQuarterTurns).
   * @param {string|Array} moveInput
   * @param {number} [size=3]
   * @returns {Object[]}
   */
  static parseCanonical(moveInput, size = 3) {
    return parseMoveSequence(moveInput, size);
  }

  /**
   * Parse and validate a single move token for a given cube size.
   * @param {string|Object} token
   * @param {number} [size=3]
   * @returns {Object}
   */
  static parseMove(token, size = 3) {
    return parseMove(token, size);
  }

  /**
   * Verifies if a token represents valid unambiguous notation for the given cube size.
   * @param {string} token - The notation token.
   * @param {number} [size=3]
   * @returns {boolean}
   */
  static isValidMove(token, size = 3) {
    return tryParseMove(token, size).valid;
  }

  /**
   * Serialize canonical move objects or tokens back to canonical space-separated notation.
   * @param {Array|string} moves
   * @param {number} [size=3]
   * @returns {string}
   */
  static serialize(moves, size = 3) {
    return serializeMoves(moves, size);
  }
}

export default MoveParser;
