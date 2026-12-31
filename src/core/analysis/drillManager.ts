import { historyForPath, type SearchHistory } from '../engine/searchHistory';
import { makeSanAndPlay } from 'chessops/san';
import type { Color, Role, SquareName } from 'chessops/types';
import { makeUci, parseUci } from 'chessops/util';
import {
  positionFromFen,
  resolveBoardMove,
  snapshotPosition,
  type BoardDests,
} from '../chess/gameManager';
import type { MoveNode } from '../chess/moveTree';
import { getCachedEval } from '../storage/db';
import { computeWinLoss, scoreToWinPercent, type GameReviewSummary } from './classifier';

export type DrillTargetSide = 'white' | 'black' | 'both';

export interface DrillItem {
  id: string;
  ply: number;
  moveNumber: number;
  fenBefore: string;
  history?: SearchHistory;
  dests: BoardDests;
  isCheck: boolean;
  playedSan: string;
  playedUci: string;
  bestMoveUci: string;
  bestMoveSan: string;
  winBeforeWhite: number;
  deltaW: number;
  side: Color;
  classification: 'mistake' | 'blunder';
}

export type DrillStatus = 'prompt' | 'passed' | 'retry' | 'revealed' | 'completed';

export interface DrillAttemptOutcome {
  passed: boolean;
  status: DrillStatus;
  message: string;
  playedSan: string | null;
}

const PASS_TOLERANCE_WIN_LOSS = 5;

function uciToSanAtFen(fen: string, uci: string): string {
  const pos = positionFromFen(fen);
  if (!pos) return uci;
  const move = parseUci(uci);
  if (!move || !pos.isLegal(move)) return uci;
  return makeSanAndPlay(pos, move);
}

/**
 * Extracts every Mistake and Blunder from a reviewed game for the selected side(s).
 */
export function extractMistakeDrills(
  mainlineNodes: MoveNode[],
  summary: GameReviewSummary,
  targetSide: DrillTargetSide = 'both'
): DrillItem[] {
  const drills: DrillItem[] = [];

  for (let i = 1; i < mainlineNodes.length; i++) {
    const prevNode = mainlineNodes[i - 1];
    const currNode = mainlineNodes[i];
    if (!prevNode || !currNode) continue;

    const classified = summary.movesByPly[currNode.ply];
    if (!classified) continue;
    if (classified.classification !== 'mistake' && classified.classification !== 'blunder') {
      continue;
    }
    if (targetSide !== 'both' && classified.moverColor !== targetSide) {
      continue;
    }
    if (!classified.bestMoveUci) continue;

    const bestMoveSan = uciToSanAtFen(prevNode.fen, classified.bestMoveUci);

    drills.push({
      id: `drill-${currNode.ply}`,
      ply: currNode.ply,
      moveNumber: currNode.moveNumber,
      fenBefore: prevNode.fen,
      history: historyForPath(mainlineNodes, i - 1),
      dests: prevNode.dests,
      isCheck: prevNode.isCheck,
      playedSan: classified.san,
      playedUci: classified.uci,
      bestMoveUci: classified.bestMoveUci,
      bestMoveSan,
      winBeforeWhite: classified.winBeforeWhite,
      deltaW: classified.deltaW,
      side: classified.moverColor,
      classification: classified.classification,
    });
  }

  return drills;
}

export class DrillSession {
  private allItems: DrillItem[];
  private items: DrillItem[];
  private targetSide: DrillTargetSide;
  private index = 0;
  private status: DrillStatus = 'prompt';
  private hintUsed = false;
  private solvedCount = 0;
  private attemptsOnCurrent = 0;
  private message = 'Find the best move instead of the mistake.';

  constructor(
    mainlineNodes: MoveNode[],
    summary: GameReviewSummary,
    targetSide: DrillTargetSide = 'both'
  ) {
    this.allItems = extractMistakeDrills(mainlineNodes, summary, 'both');
    this.targetSide = targetSide;
    this.items = this.filterBySide(this.allItems, targetSide);
    if (this.items.length === 0) {
      this.status = 'completed';
      this.message = 'No mistakes or blunders for this side.';
    }
  }

  public getTargetSide(): DrillTargetSide {
    return this.targetSide;
  }

  public getAllCount(): number {
    return this.allItems.length;
  }

  public getTotal(): number {
    return this.items.length;
  }

  public getIndex(): number {
    return this.index;
  }

  public getStatus(): DrillStatus {
    return this.status;
  }

  public getSolvedCount(): number {
    return this.solvedCount;
  }

  public isHintUsed(): boolean {
    return this.hintUsed;
  }

  public getMessage(): string {
    return this.message;
  }

  public getCurrentItem(): DrillItem | null {
    return this.items[this.index] ?? null;
  }

  public getHintSquare(): SquareName | null {
    if (!this.hintUsed) return null;
    const item = this.getCurrentItem();
    if (!item || item.bestMoveUci.length < 2) return null;
    return item.bestMoveUci.slice(0, 2) as SquareName;
  }

  public setTargetSide(side: DrillTargetSide): void {
    this.targetSide = side;
    this.items = this.filterBySide(this.allItems, side);
    this.index = 0;
    this.solvedCount = 0;
    this.hintUsed = false;
    this.attemptsOnCurrent = 0;
    if (this.items.length === 0) {
      this.status = 'completed';
      this.message = 'No mistakes or blunders for this side.';
    } else {
      this.status = 'prompt';
      this.message = 'Find the best move instead of the mistake.';
    }
  }

  public useHint(): SquareName | null {
    if (this.status === 'completed' || this.status === 'passed' || this.status === 'revealed') {
      return this.getHintSquare();
    }
    this.hintUsed = true;
    this.message = 'Hint: move the highlighted piece.';
    return this.getHintSquare();
  }

  public revealSolution(): void {
    const item = this.getCurrentItem();
    if (!item) return;
    this.status = 'revealed';
    this.message = `Best move was ${item.bestMoveSan} (instead of ${item.playedSan}).`;
  }

  public skip(): void {
    this.advance();
  }

  public next(): void {
    this.advance();
  }

  /**
   * Synchronous attempt evaluation using bestMoveUci or an optional pre-evaluated Win%.
   */
  public evaluateAttempt(
    orig: SquareName,
    dest: SquareName,
    promotion: Role = 'queen',
    candidateWinAfterWhite?: number
  ): DrillAttemptOutcome {
    const item = this.getCurrentItem();
    if (!item || this.status === 'completed' || this.status === 'passed' || this.status === 'revealed') {
      return { passed: false, status: this.status, message: this.message, playedSan: null };
    }

    const pos = positionFromFen(item.fenBefore);
    if (!pos) {
      return { passed: false, status: this.status, message: 'Invalid drill position.', playedSan: null };
    }

    const move = resolveBoardMove(pos, orig, dest, promotion);
    if (!move) {
      return { passed: false, status: this.status, message: 'Illegal move.', playedSan: null };
    }

    const playedUci = makeUci(move);
    const playedSan = makeSanAndPlay(pos, move);
    this.attemptsOnCurrent += 1;

    const withinWinTolerance =
      candidateWinAfterWhite !== undefined &&
      computeWinLoss(item.winBeforeWhite, candidateWinAfterWhite, item.side) <=
        PASS_TOLERANCE_WIN_LOSS;

    if (playedUci === item.bestMoveUci || withinWinTolerance) {
      this.status = 'passed';
      if (this.attemptsOnCurrent === 1 && !this.hintUsed) {
        this.solvedCount += 1;
      }
      this.message = `Nice find! ${playedSan} solves the position.`;
      return { passed: true, status: this.status, message: this.message, playedSan };
    }

    this.status = 'retry';
    this.message = `Not quite (${playedSan}) — try again.`;
    return { passed: false, status: this.status, message: this.message, playedSan };
  }

  /**
   * Checks IndexedDB evalCache for alternative good moves before falling back to retry.
   */
  public async evaluateAttemptWithCache(
    orig: SquareName,
    dest: SquareName,
    promotion: Role = 'queen'
  ): Promise<DrillAttemptOutcome> {
    const item = this.getCurrentItem();
    if (!item) {
      return { passed: false, status: this.status, message: this.message, playedSan: null };
    }

    const pos = positionFromFen(item.fenBefore);
    if (!pos) {
      return this.evaluateAttempt(orig, dest, promotion);
    }

    const move = resolveBoardMove(pos, orig, dest, promotion);
    if (!move) {
      return this.evaluateAttempt(orig, dest, promotion);
    }

    const playedUci = makeUci(move);
    if (playedUci === item.bestMoveUci) {
      return this.evaluateAttempt(orig, dest, promotion);
    }

    pos.play(move);
    const resultingFen = snapshotPosition(pos).fen;
    const history = resultingFen.split(' ')[4] === '0' ? undefined : {
      baseFen: item.history?.baseFen ?? item.fenBefore,
      moves: [...(item.history?.moves ?? []), playedUci],
    };
    const cached = await getCachedEval(resultingFen, 0, history);
    if (cached) {
      const score =
        cached.scoreMate !== null
          ? { type: 'mate' as const, value: cached.scoreMate }
          : { type: 'cp' as const, value: cached.scoreCp ?? 0 };
      const winAfterWhite = scoreToWinPercent(score);
      return this.evaluateAttempt(orig, dest, promotion, winAfterWhite);
    }

    return this.evaluateAttempt(orig, dest, promotion);
  }

  private advance(): void {
    if (this.index + 1 >= this.items.length) {
      this.status = 'completed';
      this.message = `Drill complete! Solved ${this.solvedCount} of ${this.items.length} cleanly.`;
      return;
    }

    this.index += 1;
    this.status = 'prompt';
    this.hintUsed = false;
    this.attemptsOnCurrent = 0;
    this.message = 'Find the best move instead of the mistake.';
  }

  private filterBySide(items: DrillItem[], side: DrillTargetSide): DrillItem[] {
    if (side === 'both') return [...items];
    return items.filter((item) => item.side === side);
  }
}
