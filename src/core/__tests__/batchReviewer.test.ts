import { describe, expect, it, vi } from 'vitest';
import {
  BatchReviewer,
  MT_NODE_BUDGET,
  ST_OR_MOBILE_NODE_BUDGET,
  selectReviewNodeBudget,
  type ReviewCacheLike,
  type ReviewEngineLike,
} from '../analysis/batchReviewer';
import { detectOpening } from '../analysis/openingBook';
import { SAMPLE_PGN } from '../chess/gameManager';
import { MoveTree } from '../chess/moveTree';
import type { SingleEvalResult } from '../engine/engineController';
import { normalizeFenForCache, type EvalCacheEntry } from '../storage/db';

describe('BatchReviewer & OpeningBook', () => {
  it('normalizes FENs to 4 fields for opening-book transpositions', () => {
    const f1 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';
    const f2 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 4 12';
    expect(normalizeFenForCache(f1)).toBe(
      'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3'
    );
    expect(normalizeFenForCache(f1)).toBe(normalizeFenForCache(f2));
  });

  it('selects node budgets based on threading and viewport width', () => {
    expect(selectReviewNodeBudget(true, false)).toBe(MT_NODE_BUDGET);
    expect(selectReviewNodeBudget(false, false)).toBe(ST_OR_MOBILE_NODE_BUDGET);
    expect(selectReviewNodeBudget(true, true)).toBe(ST_OR_MOBILE_NODE_BUDGET);
  });

  it('evaluates single-pass with cache hits, stores misses, and always restores MultiPV 3', async () => {
    const tree = MoveTree.fromPgn('1. e4 e5 2. Nf3 *');
    const mainline = tree.getMainline(); // 4 nodes (ply 0..3)

    const cacheMap = new Map<string, EvalCacheEntry>();
    // Pre-populate ply 0 in cache with >= 80000 nodes
    cacheMap.set(normalizeFenForCache(mainline[0]!.fen), {
      normalizedFen: normalizeFenForCache(mainline[0]!.fen),
      scoreCp: 25,
      scoreMate: null,
      bestMoveUci: 'e2e4',
      depth: 14,
      nodes: 80000,
      updatedAt: Date.now(),
    });

    const mockCache: ReviewCacheLike = {
      async getCachedEval(fen, minNodes = 0) {
        const entry = cacheMap.get(normalizeFenForCache(fen));
        if (!entry || entry.nodes < minNodes) return null;
        return entry;
      },
      async putCachedEval(fen, entry) {
        cacheMap.set(normalizeFenForCache(fen), {
          normalizedFen: normalizeFenForCache(fen),
          scoreCp: entry.scoreCp,
          scoreMate: entry.scoreMate,
          bestMoveUci: entry.bestMoveUci,
          depth: entry.depth,
          nodes: entry.nodes,
          updatedAt: Date.now(),
        });
      },
    };

    const setMultiPvCalls: Array<1 | 3> = [];
    const evaluateCalls: string[] = [];

    const mockEngine: ReviewEngineLike = {
      isMultiThreaded: () => true,
      setMultiPv: (count) => {
        setMultiPvCalls.push(count);
      },
      evaluatePositionOnce: vi.fn(async (fen, nodes): Promise<SingleEvalResult> => {
        evaluateCalls.push(fen);
        return {
          fen,
          score: { type: 'cp', value: 20 },
          bestMoveUci: 'e7e5',
          bestPvUci: ['e7e5'],
          depth: 13,
          nodes,
        };
      }),
    };

    const progressUpdates: Array<{ completed: number; total: number; cachedHits: number }> = [];
    const reviewer = new BatchReviewer();
    const summary = await reviewer.reviewMainline(mainline, mockEngine, {
      cache: mockCache,
      onProgress: (p) => progressUpdates.push(p),
    });

    // Ply 0 came from cache, so only plies 1, 2, 3 called engine (3 calls, <= N+1)
    expect(evaluateCalls).toHaveLength(3);
    expect(progressUpdates[progressUpdates.length - 1]).toEqual({
      completed: 4,
      total: 4,
      cachedHits: 1,
    });
    expect(cacheMap.size).toBe(4);
    expect(summary.white.moveCount).toBe(2);
    expect(summary.black.moveCount).toBe(1);
    expect(setMultiPvCalls[0]).toBe(1);
    expect(setMultiPvCalls[setMultiPvCalls.length - 1]).toBe(3);
  });

  it('restores MultiPV 3 when aborted mid-review', async () => {
    const tree = MoveTree.fromPgn('1. e4 e5 2. Nf3 Nc6 *');
    const mainline = tree.getMainline();

    const setMultiPvCalls: Array<1 | 3> = [];
    const reviewer = new BatchReviewer();

    const mockCache: ReviewCacheLike = {
      async getCachedEval() {
        return null;
      },
      async putCachedEval() {},
    };

    let callCount = 0;
    const mockEngine: ReviewEngineLike = {
      isMultiThreaded: () => false,
      setMultiPv: (count) => {
        setMultiPvCalls.push(count);
      },
      evaluatePositionOnce: async (fen, nodes, signal) => {
        callCount += 1;
        if (callCount === 2) {
          reviewer.abort();
        }
        if (signal?.aborted) {
          throw new Error('Evaluation aborted');
        }
        return {
          fen,
          score: { type: 'cp', value: 15 },
          bestMoveUci: 'e2e4',
          bestPvUci: ['e2e4'],
          depth: 10,
          nodes,
        };
      },
    };

    await expect(
      reviewer.reviewMainline(mainline, mockEngine, { cache: mockCache })
    ).rejects.toThrow();

    expect(reviewer.isRunning()).toBe(false);
    expect(setMultiPvCalls).toEqual([1, 3]);
  });

  it('detects the deepest ECO opening offline from Opera House Game', () => {
    const tree = MoveTree.fromPgn(SAMPLE_PGN);
    const fens = tree.getMainline().map((n) => n.fen);
    const opening = detectOpening(fens);
    expect(opening).not.toBeNull();
    expect(opening?.eco).toBe('C41');
    expect(opening?.name).toContain('Philidor');
    expect(opening?.lastBookPly).toBe(6);
  });
});
