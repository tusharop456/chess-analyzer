import { normalizeFenForCache } from '../storage/db';
import { ECO_BY_NORMALIZED_FEN } from './ecoData';

export interface DetectedOpening {
  eco: string;
  name: string;
  lastBookPly: number;
}

/**
 * Walks mainline FENs from ply 0..N and returns the deepest matched ECO opening.
 */
export function detectOpening(mainlineFens: string[]): DetectedOpening | null {
  let matched: DetectedOpening | null = null;

  for (let ply = 0; ply < mainlineFens.length; ply++) {
    const fen = mainlineFens[ply];
    if (!fen) continue;
    const normalized = normalizeFenForCache(fen);
    const entry = ECO_BY_NORMALIZED_FEN[normalized];
    if (entry) {
      matched = {
        eco: entry.eco,
        name: entry.name,
        lastBookPly: ply,
      };
    }
  }

  return matched;
}
