import { historyForPath, type SearchHistory } from '../engine/searchHistory';
import type { MoveNode } from '../chess/moveTree';
import type { SingleEvalResult } from '../engine/engineController';
import type { NormalizedScore } from '../engine/uciParser';
import {
  getCachedEval,
  putCachedEval,
  type EvalCacheEntry,
  type NewEvalCacheEntry,
} from '../storage/db';
import {
  classifyGame,
  type ClassifierConfig,
  type GameReviewSummary,
  type PlyEvalSnapshot,
} from './classifier';
import { detectOpening } from './openingBook';

export const MT_NODE_BUDGET = 80_000;
export const ST_OR_MOBILE_NODE_BUDGET = 30_000;

export interface ReviewProgress {
  completed: number;
  total: number;
  cachedHits: number;
}

export interface ReviewEngineLike {
  isMultiThreaded(): boolean;
  setMultiPv(count: 1 | 3): void;
  evaluatePositionOnce(
    fen: string,
    nodes: number,
    signal?: AbortSignal,
    history?: SearchHistory
  ): Promise<SingleEvalResult>;
}

export interface ReviewCacheLike {
  getCachedEval(fen: string, minNodes?: number, history?: SearchHistory): Promise<EvalCacheEntry | null>;
  putCachedEval(fen: string, entry: NewEvalCacheEntry, history?: SearchHistory): Promise<void>;
}

export interface BatchReviewOptions {
  isNarrowViewport?: boolean;
  classifierConfig?: Partial<ClassifierConfig>;
  onProgress?: (progress: ReviewProgress) => void;
  cache?: ReviewCacheLike;
}

const defaultCache: ReviewCacheLike = {
  getCachedEval,
  putCachedEval,
};

function cacheEntryToSnapshot(entry: EvalCacheEntry): PlyEvalSnapshot {
  const score: NormalizedScore =
    entry.scoreMate !== null
      ? { type: 'mate', value: entry.scoreMate }
      : { type: 'cp', value: entry.scoreCp ?? 0 };

  const bestPvUci =
    entry.bestPvUci && entry.bestPvUci.length > 0
      ? entry.bestPvUci.slice(0, 6)
      : entry.bestMoveUci
        ? [entry.bestMoveUci]
        : [];

  return {
    score,
    bestMoveUci: entry.bestMoveUci,
    bestPvUci,
    depth: entry.depth,
    nodes: entry.nodes,
  };
}

function terminalNodeSnapshot(node: MoveNode): PlyEvalSnapshot {
  if (node.isCheck) {
    // Side to move is checkmated -> the opposite side delivered mate.
    const score: NormalizedScore =
      node.turn === 'black' ? { type: 'mate', value: 1 } : { type: 'mate', value: -1 };
    return { score, bestMoveUci: null, depth: 0, nodes: 0 };
  }
  return {
    score: { type: 'cp', value: 0 },
    bestMoveUci: null,
    depth: 0,
    nodes: 0,
  };
}

export function selectReviewNodeBudget(
  multiThreaded: boolean,
  isNarrowViewport = false
): number {
  if (!multiThreaded || isNarrowViewport) {
    return ST_OR_MOBILE_NODE_BUDGET;
  }
  return MT_NODE_BUDGET;
}

export class BatchReviewer {
  private abortController: AbortController | null = null;
  private running = false;

  public isRunning(): boolean {
    return this.running;
  }

  public abort(): void {
    this.abortController?.abort();
  }

  public async reviewMainline(
    mainlineNodes: MoveNode[],
    engine: ReviewEngineLike,
    options: BatchReviewOptions = {}
  ): Promise<GameReviewSummary> {
    if (this.running) {
      throw new Error('A batch review is already running.');
    }

    const cache = options.cache ?? defaultCache;
    const targetNodes = selectReviewNodeBudget(
      engine.isMultiThreaded(),
      options.isNarrowViewport ?? false
    );

    this.abortController = new AbortController();
    const { signal } = this.abortController;
    this.running = true;

    const total = mainlineNodes.length;
    const evalsByPly: Record<number, PlyEvalSnapshot> = {};
    let completed = 0;
    let cachedHits = 0;

    options.onProgress?.({ completed, total, cachedHits });

    try {
      engine.setMultiPv(1);

      for (const [index, node] of mainlineNodes.entries()) {
        if (signal.aborted) {
          throw new Error('Review aborted');
        }

        if (node.isGameOver) {
          evalsByPly[node.ply] = terminalNodeSnapshot(node);
          completed += 1;
          options.onProgress?.({ completed, total, cachedHits });
          continue;
        }

        const history = historyForPath(mainlineNodes, index);
        const cached = await cache.getCachedEval(node.fen, targetNodes, history);
        if (signal.aborted) {
          throw new Error('Review aborted');
        }

        if (cached) {
          evalsByPly[node.ply] = cacheEntryToSnapshot(cached);
          cachedHits += 1;
          completed += 1;
          options.onProgress?.({ completed, total, cachedHits });
          continue;
        }

        const result = await engine.evaluatePositionOnce(node.fen, targetNodes, signal, history);

        evalsByPly[node.ply] = {
          score: result.score,
          bestMoveUci: result.bestMoveUci,
          bestPvUci: result.bestPvUci,
          depth: result.depth,
          nodes: result.nodes,
        };

        await cache.putCachedEval(node.fen, {
          scoreCp: result.score.type === 'cp' ? result.score.value : null,
          scoreMate: result.score.type === 'mate' ? result.score.value : null,
          bestMoveUci: result.bestMoveUci,
          bestPvUci: result.bestPvUci,
          depth: result.depth,
          nodes: result.nodes,
        }, history);

        completed += 1;
        options.onProgress?.({ completed, total, cachedHits });
      }

      const opening = detectOpening(mainlineNodes.map((n) => n.fen));
      return classifyGame(mainlineNodes, evalsByPly, {
        bookLastPly: opening?.lastBookPly ?? 0,
        ...options.classifierConfig,
      });
    } finally {
      this.running = false;
      this.abortController = null;
      engine.setMultiPv(3);
    }
  }
}
