import { makeSanAndPlay } from 'chessops/san';
import type { Color, SquareName } from 'chessops/types';
import { opposite, parseUci } from 'chessops/util';
import {
  moveLastSquares,
  positionFromFen,
  snapshotPosition,
  type BoardDests,
} from '../chess/gameManager';
import { formatEvalScore, type NormalizedScore } from '../engine/uciParser';
import { computeMaterialDiff, type MoveClassification } from './classifier';

export interface ExplainMoveParams {
  fenBefore: string;
  fenAfter: string;
  playedSan: string;
  playedUci: string;
  moverColor: Color;
  classification: MoveClassification;
  evalBefore: NormalizedScore;
  evalAfter: NormalizedScore;
  bestMoveUci: string | null;
  bestPvUci: string[];
  followUpPvUci?: string[];
  openingName?: string | null;
}

export interface MoveExplanation {
  headline: string;
  detail: string;
  bestMoveSan: string | null;
  followUpSan: string[];
  followUpUci: string[];
  followUpStartFen: string;
}

function uciToSan(fen: string, uci: string | null): string | null {
  if (!uci) return null;
  const pos = positionFromFen(fen);
  if (!pos) return null;
  const move = parseUci(uci);
  if (!move || !pos.isLegal(move)) return null;
  return makeSanAndPlay(pos, move);
}

function isWinningMateFor(score: NormalizedScore, side: Color): boolean {
  if (score.type !== 'mate') return false;
  return side === 'white' ? score.value > 0 : score.value < 0;
}

function pvMaterialGainFor(startFen: string, pvUci: string[], perspective: Color): number {
  const startPos = positionFromFen(startFen);
  if (!startPos || pvUci.length === 0) return 0;

  const initialDiff = computeMaterialDiff(startPos, perspective);
  const simPos = startPos.clone();

  for (const uci of pvUci.slice(0, 6)) {
    const move = parseUci(uci);
    if (!move || !simPos.isLegal(move)) break;
    simPos.play(move);
  }

  return computeMaterialDiff(simPos, perspective) - initialDiff;
}

function pvToSanTokens(startFen: string, pvUci: string[], maxPlies = 6): string[] {
  if (pvUci.length === 0) return [];
  const pos = positionFromFen(startFen);
  if (!pos) return [];

  const tokens: string[] = [];
  const limit = Math.min(pvUci.length, maxPlies);

  for (let i = 0; i < limit; i++) {
    const uciStr = pvUci[i];
    if (!uciStr) break;
    const move = parseUci(uciStr);
    if (!move || !pos.isLegal(move)) break;

    const moveNum = pos.fullmoves;
    const isWhite = pos.turn === 'white';
    const san = makeSanAndPlay(pos, move);

    if (isWhite) {
      tokens.push(`${moveNum}. ${san}`);
    } else if (i === 0) {
      tokens.push(`${moveNum}... ${san}`);
    } else {
      tokens.push(san);
    }
  }

  return tokens;
}

const HEADLINE_LABELS: Record<MoveClassification, { symbol: string; title: string }> = {
  brilliant: { symbol: '!!', title: 'Brilliant' },
  great: { symbol: '!', title: 'Great Move' },
  best: { symbol: '★', title: 'Best Move' },
  book: { symbol: 'Book', title: 'Book Move' },
  excellent: { symbol: '✓', title: 'Excellent' },
  good: { symbol: '✓', title: 'Good' },
  inaccuracy: { symbol: '?!', title: 'Inaccuracy' },
  mistake: { symbol: '?', title: 'Mistake' },
  blunder: { symbol: '??', title: 'Blunder' },
};

/**
 * Generates deterministic chess explanations and follow-up lines purely from chessops board state,
 * Stockfish scores, and principal variations (zero external APIs).
 */
export function explainMove(params: ExplainMoveParams): MoveExplanation {
  const {
    fenBefore,
    fenAfter,
    playedSan,
    moverColor,
    classification,
    evalBefore,
    evalAfter,
    bestMoveUci,
    bestPvUci,
    followUpPvUci = [],
    openingName,
  } = params;

  const opponent = opposite(moverColor);
  const opponentLabel = opponent === 'white' ? 'White' : 'Black';
  const bestMoveSan = uciToSan(fenBefore, bestMoveUci);

  const isNegativeMove =
    classification === 'inaccuracy' ||
    classification === 'mistake' ||
    classification === 'blunder';

  // For errors, "Show Follow-Up" shows the missed best line from fenBefore (or refutation from fenAfter if PV missing)
  const useBestLineFromBefore = isNegativeMove && bestPvUci.length > 0;
  const followUpStartFen = useBestLineFromBefore ? fenBefore : fenAfter;
  const followUpUci = (useBestLineFromBefore ? bestPvUci : followUpPvUci).slice(0, 6);
  const followUpSan = pvToSanTokens(followUpStartFen, followUpUci, 6);

  const meta = HEADLINE_LABELS[classification];
  const headline = `${meta.symbol} ${meta.title} — ${playedSan}`;

  const beforeStr = formatEvalScore(evalBefore);
  const afterStr = formatEvalScore(evalAfter);
  const bestNote = bestMoveSan && bestMoveSan !== playedSan ? ` ${bestMoveSan} was best.` : '';

  if (classification === 'book') {
    return {
      headline,
      detail: openingName
        ? `Book move — ${openingName}.`
        : 'Standard opening theory.',
      bestMoveSan,
      followUpSan,
      followUpUci,
      followUpStartFen,
    };
  }

  if (classification === 'brilliant') {
    return {
      headline,
      detail: `Brilliant sacrifice — maintains the initiative despite giving up or risking material (${beforeStr} → ${afterStr}).`,
      bestMoveSan,
      followUpSan,
      followUpUci,
      followUpStartFen,
    };
  }

  if (classification === 'great') {
    return {
      headline,
      detail: `Critical precision — finds the engine's top move (${playedSan}) to seize or hold the position (${beforeStr} → ${afterStr}).`,
      bestMoveSan,
      followUpSan,
      followUpUci,
      followUpStartFen,
    };
  }

  if (classification === 'best' || classification === 'excellent' || classification === 'good') {
    return {
      headline,
      detail:
        classification === 'best'
          ? `Engine's top choice (${afterStr}).`
          : `Solid continuation (${beforeStr} → ${afterStr}).${bestNote}`,
      bestMoveSan,
      followUpSan,
      followUpUci,
      followUpStartFen,
    };
  }

  // Error analysis: 1) Allows forced mate, 2) Missed forced mate, 3) Material swing, 4) Positional eval drop
  if (isWinningMateFor(evalAfter, opponent)) {
    const mateIn = Math.abs(evalAfter.value);
    const refMove = uciToSan(fenAfter, followUpPvUci[0] ?? null);
    return {
      headline,
      detail: `Allows forced mate in ${mateIn}${refMove ? ` after ${refMove}` : ''}.${bestNote}`,
      bestMoveSan,
      followUpSan,
      followUpUci,
      followUpStartFen,
    };
  }

  if (isWinningMateFor(evalBefore, moverColor) && !isWinningMateFor(evalAfter, moverColor)) {
    const missedMateIn = Math.abs(evalBefore.value);
    return {
      headline,
      detail: `Missed a forced mate in ${missedMateIn}.${bestMoveSan ? ` ${bestMoveSan} was winning.` : ''}`,
      bestMoveSan,
      followUpSan,
      followUpUci,
      followUpStartFen,
    };
  }

  // Check material loss along opponent's refutation from fenAfter vs fenBefore
  const opponentRefutationGain = pvMaterialGainFor(fenAfter, followUpPvUci, opponent);
  const beforePos = positionFromFen(fenBefore);
  const afterPos = positionFromFen(fenAfter);
  const immediateLoss =
    beforePos && afterPos
      ? computeMaterialDiff(beforePos, moverColor) - computeMaterialDiff(afterPos, moverColor)
      : 0;

  if (opponentRefutationGain >= 1 || immediateLoss >= 1) {
    return {
      headline,
      detail: `Allows ${opponentLabel} to win material (eval ${beforeStr} → ${afterStr}).${bestNote}`,
      bestMoveSan,
      followUpSan,
      followUpUci,
      followUpStartFen,
    };
  }

  // Check missed material tactic along bestPvUci from fenBefore
  const missedTacticGain = pvMaterialGainFor(fenBefore, bestPvUci, moverColor);
  if (missedTacticGain >= 1 && bestMoveSan) {
    return {
      headline,
      detail: `Misses a tactic to win material (${beforeStr} → ${afterStr}). ${bestMoveSan} was best.`,
      bestMoveSan,
      followUpSan,
      followUpUci,
      followUpStartFen,
    };
  }

  return {
    headline,
    detail: `Eval dropped from ${beforeStr} to ${afterStr}.${bestNote}`,
    bestMoveSan,
    followUpSan,
    followUpUci,
    followUpStartFen,
  };
}

export interface FollowUpPosition {
  fen: string;
  turn: Color;
  lastMove: [SquareName, SquareName] | undefined;
  isCheck: boolean;
  dests: BoardDests;
}

/**
 * Replays a follow-up UCI continuation into board snapshots for interactive preview.
 */
export function buildFollowUpPositions(
  startFen: string,
  pvUci: string[]
): FollowUpPosition[] {
  const pos = positionFromFen(startFen);
  if (!pos) return [];

  const initial = snapshotPosition(pos);
  const positions: FollowUpPosition[] = [
    {
      fen: initial.fen,
      turn: initial.turn,
      lastMove: undefined,
      isCheck: initial.isCheck,
      dests: initial.dests,
    },
  ];

  for (const uci of pvUci.slice(0, 6)) {
    const move = parseUci(uci);
    if (!move || !pos.isLegal(move)) break;
    const lastMove = moveLastSquares(move);
    pos.play(move);
    const snap = snapshotPosition(pos);
    positions.push({
      fen: snap.fen,
      turn: snap.turn,
      lastMove,
      isCheck: snap.isCheck,
      dests: snap.dests,
    });
  }

  return positions;
}
