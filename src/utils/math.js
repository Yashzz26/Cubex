import { invertMoveToken } from '../cube/MoveNotation.js';

/**
 * Math utilities for rotation snapping and matrix calculations.
 */

/**
 * Snap angle to nearest 90 degree step.
 * @param {number} angle - Angle in radians.
 * @returns {number} Snapped angle in radians.
 */
export const snapTo90 = (angle) => {
  const halfPi = Math.PI / 2;
  return Math.round(angle / halfPi) * halfPi;
};

/**
 * Normalize an angle to be within [-PI, PI].
 */
export const normalizeAngle = (angle) => {
  while (angle <= -Math.PI) angle += Math.PI * 2;
  while (angle > Math.PI) angle -= Math.PI * 2;
  return angle;
};

/**
 * Calculates the inverse of a standard, wide, inner-layer, or slice move notation.
 * @param {string|Object} move - Move token (e.g. "R", "U'", "F2", "Rw", "2R'", "M").
 * @param {number|null} [size=null] - Optional cube size for strict validation.
 * @returns {string} The inverse move token.
 */
export const getInverseMove = (move, size = null) => {
  return invertMoveToken(move, size);
};

/**
 * Calculates the inverse of a space-separated or array move sequence.
 * @param {string|string[]|Object[]} moveInput
 * @param {number|null} [size=null] - Optional cube size for strict validation.
 * @returns {string[]}
 */
export const getInverseSequence = (moveInput, size = null) => {
  const moves = Array.isArray(moveInput)
    ? moveInput
    : typeof moveInput === 'string'
      ? moveInput.trim().split(/\s+/).filter(Boolean)
      : [];
  return moves.slice().reverse().map(move => getInverseMove(move, size)).filter(Boolean);
};
