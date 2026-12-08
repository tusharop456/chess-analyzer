import { describe, expect, it } from 'vitest';
import {
  classifyGame,
  computeWinLoss,
  cpToWinPercent,
  moveAccuracy,
  scoreToWinPercent,
  type PlyEvalSnapshot,
} from '../analysis/classifier';
import { MoveTree } from '../chess/moveTree';

describe('classifier', () => {
  it('computes Lichess Win% curve and clamps mate scores', () => {
    expect(cpToWinPercent(0)).toBeCloseTo(50, 5);
    expect(cpToWinPercent(300) + cpToWinPercent(-300)).toBeCloseTo(100, 5);
    expect(scoreToWinPercent({ type: 'mate', value: 3 })).toBe(100);
    expect(scoreToWinPercent({ type: 'mate', value: -2 })).toBe(0);
  });

  it('computes Win% loss from both White and Black mover perspectives', () => {
    // White drops from 65% to 45% => deltaW = 20
    expect(computeWinLoss(65, 45, 'white')).toBeCloseTo(20, 5);
    // White improves => deltaW = 0
    expect(computeWinLoss(50, 62, 'white')).toBe(0);

    // Black perspective: White Win% rises from 30% (Black 70%) to 55% (Black 45%) => Black lost 25%
    expect(computeWinLoss(30, 55, 'black')).toBeCloseTo(25, 5);
    // White Win% drops from 60% (Black 40%) to 35% (Black 65%) => Black gained => deltaW = 0
    expect(computeWinLoss(60, 35, 'black')).toBe(0);
  });

  it('clamps moveAccuracy to [0..100]', () => {
    expect(moveAccuracy(0)).toBeCloseTo(99.9999, 3);
    expect(moveAccuracy(0)).toBeLessThanOrEqual(100);
    expect(moveAccuracy(200)).toBeGreaterThanOrEqual(0);
    expect(moveAccuracy(100)).toBe(0);
  });

  it('classifies a game and respects custom threshold overrides', () => {
    const tree = MoveTree.fromPgn('1. e4 e5 2. Nf3 *');
    const mainline = tree.getMainline();

    // Eval snapshots:
    // ply 0: +20 cp, bestMove e2e4
    // ply 1 (1. e4): +20 cp (matches bestMove => best)
    // ply 2 (1... e5): +250 cp (White win% jumps => Black lost ~22% => mistake under default, blunder under custom)
    // ply 3 (2. Nf3): -100 cp (White win% drops sharply => blunder)
    const evals: Record<number, PlyEvalSnapshot> = {
      0: { score: { type: 'cp', value: 20 }, bestMoveUci: 'e2e4', depth: 12, nodes: 80000 },
      1: { score: { type: 'cp', value: 20 }, bestMoveUci: 'c7c5', depth: 12, nodes: 80000 },
      2: { score: { type: 'cp', value: 320 }, bestMoveUci: 'd2d4', depth: 12, nodes: 80000 },
      3: { score: { type: 'cp', value: -100 }, bestMoveUci: 'b8c6', depth: 12, nodes: 80000 },
    };

    const defaultSummary = classifyGame(mainline, evals);
    expect(defaultSummary.movesByPly[1]?.classification).toBe('best');
    expect(defaultSummary.movesByPly[2]?.classification).toBe('mistake');
    expect(defaultSummary.movesByPly[3]?.classification).toBe('blunder');
    expect(defaultSummary.white.counts.best).toBe(1);
    expect(defaultSummary.white.counts.blunder).toBe(1);
    expect(defaultSummary.black.counts.mistake).toBe(1);

    // Custom strict threshold: mistakeMaxDeltaW = 15 makes ply 2 a blunder
    const strictSummary = classifyGame(mainline, evals, {
      inaccuracyMaxDeltaW: 10,
      mistakeMaxDeltaW: 15,
    });
    expect(strictSummary.movesByPly[2]?.classification).toBe('blunder');
  });
});
