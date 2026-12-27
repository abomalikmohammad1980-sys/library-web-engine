import type {FloatAnchor} from './index_anchor_types.js';
// Transient source evidence: never serialized into the frozen model contract.
// Losing this evidence through cloning must fail closed, not guess placement.
export const wordInlineSourcePositions = new WeakMap<FloatAnchor,number>();
