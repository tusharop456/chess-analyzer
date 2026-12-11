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

  it('detects brilliant sacrifices and great turning-point moves', () => {
    const operaTree = MoveTree.fromPgn(
      '1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 *'
    );
    const operaLine = operaTree.getMainline();
    const evals: Record<number, PlyEvalSnapshot> = {};
    for (const node of operaLine) {
      evals[node.ply] = {
        score: { type: 'cp', value: 50 },
        bestMoveUci: node.children[0]?.uci ?? null,
        depth: 14,
        nodes: 80000,
      };
    }
    // Make ply 18 -> 19 (10. Nxb5) top engine move with +320 cp
    evals[18] = { score: { type: 'cp', value: 300 }, bestMoveUci: 'c3b5', depth: 14, nodes: 80000 };
    evals[19] = { score: { type: 'cp', value: 320 }, bestMoveUci: 'c6b5', depth: 14, nodes: 80000 };

    // Also make ply 13 -> 14 (7... Qe7) a Great move saving a critical position (win% jumps from 30% to 52% for Black)
    evals[13] = { score: { type: 'cp', value: 220 }, bestMoveUci: 'd8e7', depth: 14, nodes: 80000 };
    evals[14] = { score: { type: 'cp', value: -20 }, bestMoveUci: 'b1c3', depth: 14, nodes: 80000 };

    const summary = classifyGame(operaLine, evals);
    expect(summary.movesByPly[19]?.classification).toBe('brilliant');
    expect(summary.movesByPly[14]?.classification).toBe('great');
  });
});
