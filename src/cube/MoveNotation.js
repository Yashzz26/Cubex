import { SUPPORTED_CUBE_SIZES } from '../utils/constants.js';

const OUTER_FACES = new Set(['U', 'D', 'L', 'R', 'F', 'B']);
const SLICE_FACES = new Set(['M', 'E', 'S']);

// Positive-face convention: +1 quarter turn around +axis corresponds to L/D/B clockwise;
// -1 quarter turn around +axis corresponds to R/U/F clockwise.
const FACE_SPEC = {
  R: { axis: 'x', baseSign: -1, side: 'high' },
  L: { axis: 'x', baseSign: 1, side: 'low' },
  U: { axis: 'y', baseSign: -1, side: 'high' },
  D: { axis: 'y', baseSign: 1, side: 'low' },
  F: { axis: 'z', baseSign: -1, side: 'high' },
  B: { axis: 'z', baseSign: 1, side: 'low' },
  M: { axis: 'x', baseSign: 1, side: 'middle' },
  E: { axis: 'y', baseSign: 1, side: 'middle' },
  S: { axis: 'z', baseSign: -1, side: 'middle' }
};

const MOVE_TOKEN_RE = /^(\d*)([UDLRFBudlrfbMESmes])([wW]?)(['2]*)$/;

function assertSupportedSize(size) {
  if (!SUPPORTED_CUBE_SIZES.includes(size)) {
    throw new RangeError(`Cube size must be 2, 3, 4, or 5 (received ${size})`);
  }
}

function buildLayerRange(side, startDepth, count, size) {
  const layers = [];
  for (let offset = 0; offset < count; offset++) {
    const depth = startDepth + offset;
    layers.push(side === 'high' ? size - depth : depth - 1);
  }
  return layers.sort((a, b) => a - b);
}

/**
 * Parse and validate a single move token against a cube size into canonical form.
 * @param {string|Object} tokenInput
 * @param {number} [size=3]
 * @returns {Object} Frozen canonical move object.
 */
export function parseMove(tokenInput, size = 3) {
  assertSupportedSize(size);

  if (tokenInput && typeof tokenInput === 'object' && typeof tokenInput.token === 'string') {
    if (tokenInput.size === size && tokenInput.axis && Array.isArray(tokenInput.layerIndices)) {
      return tokenInput;
    }
    return parseMove(tokenInput.token, size);
  }

  if (typeof tokenInput !== 'string') {
    throw new Error('Move token must be a non-empty string');
  }

  const raw = tokenInput.trim();
  if (!raw || /\s/.test(raw)) {
    throw new Error(`Invalid move token "${tokenInput}"`);
  }

  const match = MOVE_TOKEN_RE.exec(raw);
  if (!match) {
    throw new Error(`Unsupported or malformed move token "${raw}"`);
  }

  const [, prefixStr, rawFace, wideFlag, modifier] = match;

  // Reject lowercase letters (e.g. r, u, m) because they are ambiguous between wide and inner slice turns.
  if (rawFace !== rawFace.toUpperCase()) {
    throw new Error(`Ambiguous lowercase move "${raw}"; use explicit Rw or 2R notation`);
  }

  // Reject uppercase W suffix or malformed modifiers like 2', '', '2
  if (wideFlag === 'W') {
    throw new Error(`Invalid wide modifier in "${raw}"; use lowercase "w" (e.g. Rw)`);
  }
  if (modifier !== '' && modifier !== "'" && modifier !== '2') {
    throw new Error(`Invalid move modifier "${modifier}" in "${raw}"`);
  }

  const face = rawFace;
  if (SLICE_FACES.has(face)) {
    if (prefixStr || wideFlag) {
      throw new Error(`Slice move "${raw}" cannot have a layer prefix or wide suffix`);
    }
    if (size % 2 === 0) {
      throw new RangeError(`Ambiguous middle slice "${raw}" is unsupported on even ${size}×${size} cubes`);
    }
    const spec = FACE_SPEC[face];
    const midIndex = (size - 1) / 2;
    const { signedQuarterTurns, quarterTurns } = computeTurns(spec.baseSign, modifier);
    return Object.freeze({
      token: `${face}${modifier}`,
      kind: 'slice',
      face,
      axis: spec.axis,
      layerIndices: Object.freeze([midIndex]),
      width: 1,
      depth: midIndex + 1,
      signedQuarterTurns,
      quarterTurns,
      modifier,
      size
    });
  }

  if (!OUTER_FACES.has(face)) {
    throw new Error(`Unsupported move face "${face}"`);
  }

  const spec = FACE_SPEC[face];
  const { signedQuarterTurns, quarterTurns } = computeTurns(spec.baseSign, modifier);

  // Wide turn: Rw, Uw', 2Rw, 3Rw2
  if (wideFlag === 'w') {
    const width = prefixStr ? Number(prefixStr) : 2;
    if (!Number.isInteger(width) || width < 2 || width >= size) {
      throw new RangeError(`Wide move "${raw}" requires width between 2 and ${size - 1} on a ${size}×${size} cube`);
    }
    const layerIndices = buildLayerRange(spec.side, 1, width, size);
    const canonicalPrefix = width === 2 ? '' : String(width);
    return Object.freeze({
      token: `${canonicalPrefix}${face}w${modifier}`,
      kind: 'wide',
      face,
      axis: spec.axis,
      layerIndices: Object.freeze(layerIndices),
      width,
      depth: 1,
      signedQuarterTurns,
      quarterTurns,
      modifier,
      size
    });
  }

  // Indexed inner-layer turn: 2R, 3U', 2F2
  if (prefixStr) {
    const depth = Number(prefixStr);
    if (!Number.isInteger(depth) || depth < 2 || depth >= size) {
      throw new RangeError(`Inner-layer move "${raw}" requires depth between 2 and ${size - 1} on a ${size}×${size} cube`);
    }
    const layerIndices = buildLayerRange(spec.side, depth, 1, size);
    return Object.freeze({
      token: `${depth}${face}${modifier}`,
      kind: 'inner',
      face,
      axis: spec.axis,
      layerIndices: Object.freeze(layerIndices),
      width: 1,
      depth,
      signedQuarterTurns,
      quarterTurns,
      modifier,
      size
    });
  }

  // Outer single-layer turn: R, U', F2
  const layerIndices = buildLayerRange(spec.side, 1, 1, size);
  return Object.freeze({
    token: `${face}${modifier}`,
    kind: 'outer',
    face,
    axis: spec.axis,
    layerIndices: Object.freeze(layerIndices),
    width: 1,
    depth: 1,
    signedQuarterTurns,
    quarterTurns,
    modifier,
    size
  });
}

function computeTurns(baseSign, modifier) {
  if (modifier === "'") {
    return { signedQuarterTurns: -baseSign, quarterTurns: 3 };
  }
  if (modifier === '2') {
    return { signedQuarterTurns: baseSign * 2, quarterTurns: 2 };
  }
  return { signedQuarterTurns: baseSign, quarterTurns: 1 };
}

/**
 * Attempt to parse a move token without throwing.
 * @param {string|Object} tokenInput
 * @param {number} [size=3]
 * @returns {{ valid: true, move: Object } | { valid: false, error: string }}
 */
export function tryParseMove(tokenInput, size = 3) {
  try {
    return { valid: true, move: parseMove(tokenInput, size) };
  } catch (error) {
    return { valid: false, error: error.message };
  }
}

/**
 * Parse a sequence string or array strictly into canonical move objects.
 * @param {string|Array} moveInput
 * @param {number} [size=3]
 * @returns {Object[]}
 */
export function parseMoveSequence(moveInput, size = 3) {
  assertSupportedSize(size);
  if (moveInput == null) return [];

  let tokens = [];
  if (Array.isArray(moveInput)) {
    tokens = moveInput.filter(item => item !== '' && item !== null && item !== undefined);
  } else if (typeof moveInput === 'string') {
    tokens = moveInput.trim().split(/\s+/).filter(Boolean);
  } else {
    throw new Error('Move sequence must be a string or array');
  }

  return tokens.map(token => parseMove(token, size));
}

/**
 * Serialize a canonical move object (or token) into canonical notation.
 * @param {Object|string} move
 * @param {number} [size=3]
 * @returns {string}
 */
export function serializeMove(move, size = 3) {
  if (move && typeof move === 'object' && typeof move.token === 'string') {
    return move.token;
  }
  return parseMove(move, size).token;
}

/**
 * Serialize a move sequence into space-separated canonical notation.
 * @param {Array<Object|string>|string} moves
 * @param {number} [size=3]
 * @returns {string}
 */
export function serializeMoves(moves, size = 3) {
  if (typeof moves === 'string') {
    return parseMoveSequence(moves, size).map(m => m.token).join(' ');
  }
  if (!Array.isArray(moves)) return '';
  return moves.map(m => serializeMove(m, size)).join(' ');
}

/**
 * Invert a canonical move object.
 * @param {Object|string} move
 * @param {number} [size=3]
 * @returns {Object}
 */
export function invertCanonicalMove(move, size = 3) {
  const parsed = parseMove(move, size);
  if (parsed.modifier === '2') return parsed;
  const nextModifier = parsed.modifier === "'" ? '' : "'";
  const baseToken = parsed.token.endsWith("'") ? parsed.token.slice(0, -1) : parsed.token;
  return parseMove(`${baseToken}${nextModifier}`, parsed.size);
}

/**
 * Invert a move notation string with optional size validation.
 * When size is omitted, accepts valid outer, wide, inner, and slice notation uniformly.
 * @param {string|Object} move
 * @param {number|null} [size=null]
 * @returns {string}
 */
export function invertMoveToken(move, size = null) {
  if (!move) return '';
  if (size !== null) {
    return invertCanonicalMove(move, size).token;
  }
  if (typeof move === 'object' && typeof move.token === 'string') {
    return invertCanonicalMove(move, move.size ?? 3).token;
  }
  const raw = String(move).trim();
  const match = /^(\d*[UDLRFB]w?|[MES])(['2]?)$/.exec(raw);
  if (!match) return '';
  const [, stem, modifier] = match;
  if (modifier === '2') return raw;
  return modifier === "'" ? stem : `${stem}'`;
}

/**
 * Return size-specific turn-layer modes for UI controls.
 * @param {number} size
 * @returns {Array<{ id: string, label: string, buildMove: (face: string, prime?: boolean) => string }>}
 */
export function getSupportedTurnModes(size) {
  assertSupportedSize(size);
  const modes = [
    {
      id: 'outer',
      label: 'Outer',
      buildMove: (face, prime = false) => `${face}${prime ? "'" : ''}`
    }
  ];

  if (size >= 3) {
    modes.push({
      id: 'wide',
      label: 'Wide (w)',
      buildMove: (face, prime = false) => `${face}w${prime ? "'" : ''}`
    });
  }

  if (size >= 4) {
    modes.push({
      id: 'inner',
      label: 'Inner (2x)',
      buildMove: (face, prime = false) => `2${face}${prime ? "'" : ''}`
    });
    modes.push({
      id: 'wide3',
      label: '3-Wide',
      buildMove: (face, prime = false) => `3${face}w${prime ? "'" : ''}`
    });
  }

  if (size >= 5) {
    modes.push({
      id: 'inner3',
      label: 'Middle (3x)',
      buildMove: (face, prime = false) => `3${face}${prime ? "'" : ''}`
    });
    modes.push({
      id: 'wide4',
      label: '4-Wide',
      buildMove: (face, prime = false) => `4${face}w${prime ? "'" : ''}`
    });
  }

  return modes;
}
