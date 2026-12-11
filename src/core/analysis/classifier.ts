import type { Position } from 'chessops/chess';
import { isNormal, type Color, type Role } from 'chessops/types';
import { opposite, parseUci } from 'chessops/util';
import { positionFromFen } from '../chess/gameManager';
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
  bookLastPly?: number;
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
  bestPvUci?: string[];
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
  evalBefore: NormalizedScore;
  evalAfter: NormalizedScore;
  bestMoveUci: string | null;
  bestPvUci: string[];
  followUpPvUci: string[];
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

const PIECE_VALUES: Record<Role, number> = {
  pawn: 1,
  knight: 3,
  bishop: 3,
  rook: 5,
  queen: 9,
  king: 0,
};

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
 * Computes material balance (mover's material minus opponent's material) in pawns.
 */
export function computeMaterialDiff(pos: Position, perspective: Color): number {
  let diff = 0;
  for (const [, piece] of pos.board) {
    const val = PIECE_VALUES[piece.role];
    diff += piece.color === perspective ? val : -val;
  }
  return diff;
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

function isBrilliantSacrifice(
  prevNode: MoveNode,
  currNode: MoveNode,
  moverColor: Color,
  deltaW: number,
  winAfterForMover: number,
  bestMaxDeltaW: number
): boolean {
  if (deltaW > bestMaxDeltaW || winAfterForMover < 45 || !currNode.uci) {
    return false;
  }

  const prevPos = positionFromFen(prevNode.fen);
  const currPos = positionFromFen(currNode.fen);
  const move = parseUci(currNode.uci);
  if (!prevPos || !currPos || !move || !isNormal(move)) {
    return false;
  }

  const movedPiece = prevPos.board.get(move.from);
  if (!movedPiece) return false;
  const movedVal = PIECE_VALUES[movedPiece.role];
  if (movedVal < 3) {
    // Require at least a minor piece (knight/bishop/rook/queen) for sacrifice check
    return false;
  }

  const capturedPiece = prevPos.board.get(move.to);
  const capturedVal = capturedPiece ? PIECE_VALUES[capturedPiece.role] : 0;
  const matBefore = computeMaterialDiff(prevPos, moverColor);
  const matAfter = computeMaterialDiff(currPos, moverColor);

  // Case A: Mover ends the move strictly down material compared to start of game/position
  if (matAfter < 0 && matAfter < matBefore) {
    return true;
  }

  // Case B: Moved piece lands on a square attacked by a strictly lesser enemy piece / pawn
  if (capturedVal < movedVal) {
    const attackers = currPos.kingAttackers(
      move.to,
      opposite(moverColor),
      currPos.board.occupied
    );
    for (const sq of attackers) {
      const attacker = currPos.board.get(sq);
      if (attacker && attacker.role !== 'king' && PIECE_VALUES[attacker.role] < movedVal) {
        return true;
      }
    }
  }

  return false;
}

function isGreatMove(
  prevNode: MoveNode,
  currNode: MoveNode,
  moverColor: Color,
  playedMatchesBest: boolean,
  deltaW: number,
  winBeforeForMover: number,
  winAfterForMover: number,
  evalBefore: NormalizedScore,
  evalAfter: NormalizedScore
): boolean {
  if (!playedMatchesBest || deltaW > 1 || currNode.ply <= 4) {
    return false;
  }

  // 1. Saves a losing/difficult position (<= 38% win) back to >= 45%
  if (winBeforeForMover <= 38 && winAfterForMover >= 45) {
    return true;
  }

  // 2. Decisive turning point in a balanced/unclear position (eval jumps substantially)
  const cpBeforeMover =
    evalBefore.type === 'cp'
      ? moverColor === 'white'
        ? evalBefore.value
        : -evalBefore.value
      : null;
  const cpAfterMover =
    evalAfter.type === 'cp'
      ? moverColor === 'white'
        ? evalAfter.value
        : -evalAfter.value
      : null;

  if (
    winBeforeForMover >= 40 &&
    winBeforeForMover <= 65 &&
    winAfterForMover >= 70
  ) {
    return true;
  }

  if (cpBeforeMover !== null && cpAfterMover !== null && cpBeforeMover < 150 && cpAfterMover >= 250) {
    return true;
  }

  // 3. Critical tactical defense under check or forcing mate
  if (prevNode.isCheck && winAfterForMover >= 50 && currNode.ply > 8) {
    return true;
  }

  return false;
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
  const bookLastPly = config.bookLastPly ?? 0;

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

    const winBeforeForMover =
      currNode.moverColor === 'white' ? winBeforeWhite : 100 - winBeforeWhite;
    const winAfterForMover =
      currNode.moverColor === 'white' ? winAfterWhite : 100 - winAfterWhite;

    let classification: MoveClassification;
    if (bookLastPly > 0 && currNode.ply <= bookLastPly && deltaW <= config.goodMaxDeltaW) {
      classification = 'book';
    } else if (
      isBrilliantSacrifice(
        prevNode,
        currNode,
        currNode.moverColor,
        deltaW,
        winAfterForMover,
        config.bestMaxDeltaW
      )
    ) {
      classification = 'brilliant';
    } else if (
      isGreatMove(
        prevNode,
        currNode,
        currNode.moverColor,
        playedMatchesBest,
        deltaW,
        winBeforeForMover,
        winAfterForMover,
        beforeEval.score,
        afterEval.score
      )
    ) {
      classification = 'great';
    } else {
      classification = classifyDeltaW(deltaW, playedMatchesBest, config);
    }

    const bestPvUci =
      beforeEval.bestPvUci && beforeEval.bestPvUci.length > 0
        ? beforeEval.bestPvUci.slice(0, 6)
        : beforeEval.bestMoveUci
          ? [beforeEval.bestMoveUci]
          : [];

    const followUpPvUci =
      afterEval.bestPvUci && afterEval.bestPvUci.length > 0
        ? afterEval.bestPvUci.slice(0, 6)
        : afterEval.bestMoveUci
          ? [afterEval.bestMoveUci]
          : [];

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
      evalBefore: beforeEval.score,
      evalAfter: afterEval.score,
      bestMoveUci: beforeEval.bestMoveUci,
      bestPvUci,
      followUpPvUci,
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
