import { describe, expect, it } from 'vitest';
import { classifyGame, type PlyEvalSnapshot } from '../analysis/classifier';
import { DrillSession, extractMistakeDrills } from '../analysis/drillManager';
import { MoveTree } from '../chess/moveTree';

describe('DrillManager', () => {
  function buildReviewedGame() {
    const tree = MoveTree.fromPgn('1. e4 e5 2. Nf3 Nc6 *');
    const mainline = tree.getMainline();

    // ply 0 -> 1 (1. e4): best
    // ply 1 -> 2 (1... e5): blunder (Win% jumps from 51% to 88%, best was c7c5)
    // ply 2 -> 3 (2. Nf3): mistake (Win% drops from 88% to 60%, best was d2d4)
    // ply 3 -> 4 (2... Nc6): best
    const evals: Record<number, PlyEvalSnapshot> = {
      0: { score: { type: 'cp', value: 15 }, bestMoveUci: 'e2e4', depth: 12, nodes: 80000 },
      1: { score: { type: 'cp', value: 15 }, bestMoveUci: 'c7c5', depth: 12, nodes: 80000 },
      2: { score: { type: 'cp', value: 540 }, bestMoveUci: 'd2d4', depth: 12, nodes: 80000 },
      3: { score: { type: 'cp', value: 110 }, bestMoveUci: 'b8c6', depth: 12, nodes: 80000 },
      4: { score: { type: 'cp', value: 110 }, bestMoveUci: null, depth: 12, nodes: 80000 },
    };

    const summary = classifyGame(mainline, evals);
    return { mainline, summary };
  }

  it('extracts mistakes and blunders filtered by target side', () => {
    const { mainline, summary } = buildReviewedGame();

    const both = extractMistakeDrills(mainline, summary, 'both');
    expect(both).toHaveLength(2);
    expect(both[0]?.side).toBe('black');
    expect(both[0]?.classification).toBe('blunder');
    expect(both[0]?.bestMoveSan).toBe('c5');
    expect(both[1]?.side).toBe('white');
    expect(both[1]?.classification).toBe('mistake');
    expect(both[1]?.bestMoveSan).toBe('d4');

    const whiteOnly = extractMistakeDrills(mainline, summary, 'white');
    expect(whiteOnly).toHaveLength(1);
    expect(whiteOnly[0]?.ply).toBe(3);

    const blackOnly = extractMistakeDrills(mainline, summary, 'black');
    expect(blackOnly).toHaveLength(1);
    expect(blackOnly[0]?.ply).toBe(2);
  });

  it('evaluates pass/retry attempts, hints, and queue progression', () => {
    const { mainline, summary } = buildReviewedGame();
    const session = new DrillSession(mainline, summary, 'both');

    expect(session.getTotal()).toBe(2);
    expect(session.getStatus()).toBe('prompt');

    // Drill 1 (Black to move, best move is c7c5)
    // Play wrong move d7d6 -> retry
    const retryRes = session.evaluateAttempt('d7', 'd6');
    expect(retryRes.passed).toBe(false);
    expect(retryRes.status).toBe('retry');

    // Hint reveals origin square c7
    expect(session.useHint()).toBe('c7');

    // Play best move c7c5 -> passed
    const passRes = session.evaluateAttempt('c7', 'c5');
    expect(passRes.passed).toBe(true);
    expect(passRes.status).toBe('passed');

    // Advance to Drill 2 (White to move, best move is d2d4)
    session.next();
    expect(session.getIndex()).toBe(1);
    expect(session.getStatus()).toBe('prompt');

    // Solve cleanly on first attempt without hint
    const pass2 = session.evaluateAttempt('d2', 'd4');
    expect(pass2.passed).toBe(true);
    expect(session.getSolvedCount()).toBe(1);

    // Finish queue
    session.next();
    expect(session.getStatus()).toBe('completed');
  });
});
