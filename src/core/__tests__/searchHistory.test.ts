import { describe, expect, it, vi } from 'vitest';
import { MoveTree } from '../chess/moveTree';
import { analysisPositionCommand, evaluationKey, historyForPath } from '../engine/searchHistory';
import { normalizeFenForCache } from '../storage/db';
import { StockfishWorkerClient } from '../engine/stockfishWorker';
import { BatchReviewer } from '../analysis/batchReviewer';

const line = (pgn: string) => MoveTree.fromPgn(pgn).getMainline();

describe('draw-sensitive analysis', () => {
  it('separates 49.5, 50 and 75 move clocks and rejects old four-field keys', () => {
    const board = normalizeFenForCache(line('1. Nf3 *')[0]!.fen);
    const keys = [0, 99, 100, 149, 150].map(clock => evaluationKey(`${board} ${clock} 81`));
    expect(new Set(keys).size).toBe(5);
    expect(keys).not.toContain(board);
  });

  it('distinguishes identical FENs reached by different repeated positions', () => {
    const first = line('1. Nf3 Nf6 2. Ng1 Ng8 3. Nf3 Nf6 4. Ng1 Ng8 *');
    const second = line('1. Nc3 Nc6 2. Nb1 Nb8 3. Nf3 Nf6 4. Ng1 Ng8 *');
    const fen = first[8]!.fen;
    expect(fen).toBe(second[8]!.fen);
    const history = historyForPath(first);
    expect(evaluationKey(fen, history)).not.toBe(evaluationKey(fen, historyForPath(second)));
    expect(evaluationKey(fen, history)).not.toBe(evaluationKey(fen));
    expect(analysisPositionCommand(fen, history)).toBe(
      'position fen ' + first[0]!.fen + ' moves g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8');
    expect(analysisPositionCommand(fen, historyForPath(first, 3))).toBe('position fen ' + fen);
  });

  it('resets history on pawn moves and converts castling to standard UCI', () => {
    const moves = line('1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. O-O *');
    expect(historyForPath(moves, 2)).toBeUndefined();
    const uci = analysisPositionCommand(moves[7]!.fen, historyForPath(moves));
    expect(uci).toBe('position fen ' + moves[2]!.fen + ' moves g1f3 b8c6 f1c4 g8f6 e1g1');
  });

  it('uses the same history when reading, evaluating and writing a review', async () => {
    const path = line('1. Nf3 Nf6 2. Ng1 Ng8 *');
    const read = vi.fn(async () => null);
    const write = vi.fn(async () => {});
    const evaluate = vi.fn(async (fen: string, nodes: number) => ({
      fen, score: {type:'cp' as const, value:5}, depth:10, nodes, bestMoveUci:'g1f3', bestPvUci:['g1f3'],
    }));
    await new BatchReviewer().reviewMainline(path, {
      evaluatePositionOnce:evaluate, isMultiThreaded:()=>true, setMultiPv:vi.fn(),
    }, {cache:{getCachedEval:read,putCachedEval:write}});
    const fen = path[4]!.fen;
    const history = historyForPath(path);
    expect(read).toHaveBeenLastCalledWith(fen, 80000, history);
    expect(evaluate).toHaveBeenLastCalledWith(fen, 80000, expect.anything(), history);
    expect(write).toHaveBeenLastCalledWith(fen, expect.anything(), history);
  });
});

it('releases a failed worker once and detaches callbacks', () => {
  const worker = {postMessage:vi.fn(), terminate:vi.fn(), onmessage:null, onerror:null as null | (() => void)};
  vi.stubGlobal('Worker', class { constructor() { return worker; } });
  try {
    const transport = new StockfishWorkerClient();
    worker.onerror!();
    expect(transport.getStatus()).toBe('error');
    expect(worker.onmessage).toBeNull();
    expect(worker.onerror).toBeNull();
    transport.terminate();
    expect(worker.terminate).toHaveBeenCalledOnce();
  } finally {
    vi.unstubAllGlobals();
  }
});
