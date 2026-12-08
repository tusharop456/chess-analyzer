import type { Color } from 'chessops/types';
import type { MoveNode } from '../chess/moveTree';
import type { NormalizedScore } from '../engine/uciParser';

export type MoveClassification =
  | 'best'
  | 'great'
  | 'brilliant'
  | 'book'
  | 'excellent'
  | 'good'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder';

export interface ClassifierConfig {
  bestMaxDeltaW: number;
  excellentMaxDeltaW: number;
  goodMaxDeltaW: number;
  inaccuracyMaxDeltaW: number;
  mistakeMaxDeltaW: number;
}

export const DEFAULT_CLASSIFIER_CONFIG: ClassifierConfig = {
  bestMaxDeltaW: 2,
  excellentMaxDeltaW: 5,
  goodMaxDeltaW: 10,
  inaccuracyMaxDeltaW: 20,
  mistakeMaxDeltaW: 30,
};

export interface PlyEvalSnapshot {
  score: NormalizedScore;
  bestMoveUci: string | null;
  depth: number;
  nodes: number;
}

export interface ClassifiedMove {
  ply: number;
  nodeId: string;
  san: string;
  uci: string;
  moverColor: Color;
  classification: MoveClassification;
  winBeforeWhite: number;
  winAfterWhite: number;
  deltaW: number;
  accuracy: number;
  evalAfter: NormalizedScore;
  bestMoveUci: string | null;
}

export type ClassificationCounts = Record<MoveClassification, number>;

export interface SideSummary {
  accuracy: number;
  moveCount: number;
  counts: ClassificationCounts;
}

export interface GameReviewSummary {
  movesByPly: Record<number, ClassifiedMove>;
  movesByNodeId: Record<string, ClassifiedMove>;
  evalsByPly: Record<number, PlyEvalSnapshot>;
  winPercentByPly: Record<number, number>;
  white: SideSummary;
  black: SideSummary;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function emptyCounts(): ClassificationCounts {
  return {
    best: 0,
    great: 0,
    brilliant: 0,
    book: 0,
    excellent: 0,
    good: 0,
    inaccuracy: 0,
    mistake: 0,
    blunder: 0,
  };
}

/**
 * Exact Lichess centipawn-to-win-probability curve (White's perspective, [0..100]).
 */
export function cpToWinPercent(cp: number): number {
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
}

/**
 * Converts a White-normalized score into White's Win% [0..100], clamping mate scores.
 */
export function scoreToWinPercent(score: NormalizedScore): number {
  if (score.type === 'mate') {
    if (score.value > 0) return 100;
    if (score.value < 0) return 0;
    return 50;
  }
  return cpToWinPercent(score.value);
}

/**
 * Computes Win% loss (deltaW >= 0) from the mover's perspective.
 */
export function computeWinLoss(
  winBeforeWhite: number,
  winAfterWhite: number,
  moverColor: Color
): number {
  if (moverColor === 'white') {
    return Math.max(0, winBeforeWhite - winAfterWhite);
  }
  const winBeforeBlack = 100 - winBeforeWhite;
  const winAfterBlack = 100 - winAfterWhite;
  return Math.max(0, winBeforeBlack - winAfterBlack);
}

/**
 * Exact Lichess per-move accuracy formula clamped to [0..100].
 */
export function moveAccuracy(deltaW: number): number {
  const raw = 103.1668 * Math.exp(-0.04354 * Math.max(0, deltaW)) - 3.1669;
  return clamp(raw, 0, 100);
}

export function classifyDeltaW(
  deltaW: number,
  playedMatchesBest: boolean,
  config: ClassifierConfig = DEFAULT_CLASSIFIER_CONFIG
): MoveClassification {
  if (playedMatchesBest || deltaW <= config.bestMaxDeltaW) {
    return 'best';
  }
  if (deltaW <= config.excellentMaxDeltaW) {
    return 'excellent';
  }
  if (deltaW <= config.goodMaxDeltaW) {
    return 'good';
  }
  if (deltaW <= config.inaccuracyMaxDeltaW) {
    return 'inaccuracy';
  }
  if (deltaW <= config.mistakeMaxDeltaW) {
    return 'mistake';
  }
  return 'blunder';
}

export function classifyGame(
  mainlineNodes: MoveNode[],
  evalsByPly: Record<number, PlyEvalSnapshot>,
  configOverrides?: Partial<ClassifierConfig>
): GameReviewSummary {
  const config: ClassifierConfig = {
    ...DEFAULT_CLASSIFIER_CONFIG,
    ...configOverrides,
  };

  const movesByPly: Record<number, ClassifiedMove> = {};
  const movesByNodeId: Record<string, ClassifiedMove> = {};
  const winPercentByPly: Record<number, number> = {};

  for (const node of mainlineNodes) {
    const ev = evalsByPly[node.ply];
    if (ev) {
      winPercentByPly[node.ply] = scoreToWinPercent(ev.score);
    }
  }

  const whiteCounts = emptyCounts();
  const blackCounts = emptyCounts();
  let whiteAccSum = 0;
  let whiteMoveCount = 0;
  let blackAccSum = 0;
  let blackMoveCount = 0;

  for (let i = 1; i < mainlineNodes.length; i++) {
    const prevNode = mainlineNodes[i - 1];
    const currNode = mainlineNodes[i];
    if (!prevNode || !currNode || !currNode.moverColor || !currNode.san || !currNode.uci) {
      continue;
    }

    const beforeEval = evalsByPly[prevNode.ply];
    const afterEval = evalsByPly[currNode.ply];
    if (!beforeEval || !afterEval) {
      continue;
    }

    const winBeforeWhite = scoreToWinPercent(beforeEval.score);
    const winAfterWhite = scoreToWinPercent(afterEval.score);
    const deltaW = computeWinLoss(winBeforeWhite, winAfterWhite, currNode.moverColor);
    const accuracy = moveAccuracy(deltaW);
    const playedMatchesBest =
      beforeEval.bestMoveUci !== null && currNode.uci === beforeEval.bestMoveUci;
    const classification = classifyDeltaW(deltaW, playedMatchesBest, config);

    const classified: ClassifiedMove = {
      ply: currNode.ply,
      nodeId: currNode.id,
      san: currNode.san,
      uci: currNode.uci,
      moverColor: currNode.moverColor,
      classification,
      winBeforeWhite,
      winAfterWhite,
      deltaW,
      accuracy,
      evalAfter: afterEval.score,
      bestMoveUci: beforeEval.bestMoveUci,
    };

    movesByPly[currNode.ply] = classified;
    movesByNodeId[currNode.id] = classified;

    if (currNode.moverColor === 'white') {
      whiteCounts[classification] += 1;
      whiteAccSum += accuracy;
      whiteMoveCount += 1;
    } else {
      blackCounts[classification] += 1;
      blackAccSum += accuracy;
      blackMoveCount += 1;
    }
  }

  const round1 = (v: number) => Math.round(v * 10) / 10;

  return {
    movesByPly,
    movesByNodeId,
    evalsByPly,
    winPercentByPly,
    white: {
      accuracy: whiteMoveCount > 0 ? round1(whiteAccSum / whiteMoveCount) : 100,
      moveCount: whiteMoveCount,
      counts: whiteCounts,
    },
    black: {
      accuracy: blackMoveCount > 0 ? round1(blackAccSum / blackMoveCount) : 100,
      moveCount: blackMoveCount,
      counts: blackCounts,
    },
  };
}
