export type ScoreType = 'cp' | 'mate';

export interface NormalizedScore {
  type: ScoreType;
  /** Always from White's perspective (> 0 favors White, < 0 favors Black). */
  value: number;
}

export interface ParsedUciInfo {
  depth: number;
  seldepth?: number;
  multipv: number;
  score: NormalizedScore;
  nodes?: number;
  nps?: number;
  timeMs?: number;
  pv: string[];
}

/**
 * Extracts active side to move ('w' or 'b') from a FEN string.
 */
export function getTurnFromFen(fen: string): 'w' | 'b' {
  const parts = fen.trim().split(/\s+/);
  return parts[1] === 'b' ? 'b' : 'w';
}

/**
 * Parses a UCI `info` line from Stockfish and normalizes the score to White's perspective.
 * Defaults `multipv` to `1` when omitted.
 * Returns null for non-evaluation info lines (e.g. currmove, string, bound-only estimates).
 */
export function parseUciInfoLine(line: string, fen: string): ParsedUciInfo | null {
  if (!line.startsWith('info ')) {
    return null;
  }

  // Skip informational text lines and aspiration-window bound lines for stable eval updates.
  if (line.includes(' string ') || line.includes(' lowerbound') || line.includes(' upperbound')) {
    return null;
  }

  const tokens = line.trim().split(/\s+/);
  let depth: number | undefined;
  let seldepth: number | undefined;
  let multipv = 1;
  let scoreType: ScoreType | undefined;
  let rawScore: number | undefined;
  let nodes: number | undefined;
  let nps: number | undefined;
  let timeMs: number | undefined;
  let pv: string[] = [];

  for (let i = 1; i < tokens.length; i++) {
    const token = tokens[i];
    switch (token) {
      case 'depth': {
        const val = Number(tokens[++i]);
        if (Number.isFinite(val)) depth = val;
        break;
      }
      case 'seldepth': {
        const val = Number(tokens[++i]);
        if (Number.isFinite(val)) seldepth = val;
        break;
      }
      case 'multipv': {
        const val = Number(tokens[++i]);
        if (Number.isFinite(val) && val >= 1) multipv = Math.floor(val);
        break;
      }
      case 'score': {
        const kind = tokens[++i];
        const val = Number(tokens[++i]);
        if ((kind === 'cp' || kind === 'mate') && Number.isFinite(val)) {
          scoreType = kind;
          rawScore = val;
        }
        break;
      }
      case 'nodes': {
        const val = Number(tokens[++i]);
        if (Number.isFinite(val)) nodes = val;
        break;
      }
      case 'nps': {
        const val = Number(tokens[++i]);
        if (Number.isFinite(val)) nps = val;
        break;
      }
      case 'time': {
        const val = Number(tokens[++i]);
        if (Number.isFinite(val)) timeMs = val;
        break;
      }
      case 'pv': {
        pv = tokens.slice(i + 1);
        i = tokens.length;
        break;
      }
      default:
        break;
    }
  }

  if (depth === undefined || scoreType === undefined || rawScore === undefined) {
    return null;
  }

  const sideToMove = getTurnFromFen(fen);
  const sign = sideToMove === 'b' ? -1 : 1;
  const normalizedValue = rawScore === 0 ? 0 : rawScore * sign;

  return {
    depth,
    seldepth,
    multipv,
    score: {
      type: scoreType,
      value: normalizedValue,
    },
    nodes,
    nps,
    timeMs,
    pv,
  };
}

/**
 * Parses a UCI `bestmove <move>` line. Returns null if not a bestmove line or `(none)`.
 */
export function parseBestmoveLine(line: string): string | null {
  if (!line.startsWith('bestmove ')) {
    return null;
  }
  const move = line.trim().split(/\s+/)[1];
  if (!move || move === '(none)') {
    return null;
  }
  return move;
}

/**
 * Formats a White-normalized score for display (e.g. "+1.4", "-0.3", "0.0", "M3", "-M2").
 */
export function formatEvalScore(score: NormalizedScore): string {
  if (score.type === 'mate') {
    if (score.value === 0) return 'M0';
    return score.value > 0 ? `M${score.value}` : `-M${Math.abs(score.value)}`;
  }

  const pawns = score.value / 100;
  if (Math.abs(pawns) < 0.05) {
    return '0.0';
  }
  return pawns > 0 ? `+${pawns.toFixed(1)}` : pawns.toFixed(1);
}

/**
 * Converts a White-normalized score into White's visual percentage [0..100] for the eval bar.
 * Uses Lichess-style win-probability sigmoid mapping.
 */
export function scoreToWhitePercent(score: NormalizedScore): number {
  if (score.type === 'mate') {
    if (score.value === 0) return 50;
    return score.value > 0 ? 100 : 0;
  }

  const winChance = 2 / (1 + Math.exp(-0.00368208 * score.value)) - 1;
  const pct = 50 + 50 * winChance;
  return Math.max(4, Math.min(96, pct));
}
