import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EngineController, type EngineAnalysis } from '../engine/engineController';
import type { TransportStatus, UciTransport } from '../engine/stockfishWorker';

class MockUciTransport implements UciTransport {
  public sentCommands: string[] = [];
  private readyState = false;
  private multiThreaded = true;
  private lineListeners = new Set<(line: string) => void>();
  private statusListeners = new Set<(status: TransportStatus, mt: boolean) => void>();

  public send(command: string): void {
    this.sentCommands.push(command);
  }

  public onRawLine(callback: (line: string) => void): () => void {
    this.lineListeners.add(callback);
    return () => this.lineListeners.delete(callback);
  }

  public onStatusChange(
    callback: (status: TransportStatus, multiThreaded: boolean) => void
  ): () => void {
    this.statusListeners.add(callback);
    callback(this.readyState ? 'ready' : 'loading', this.multiThreaded);
    return () => this.statusListeners.delete(callback);
  }

  public isReady(): boolean {
    return this.readyState;
  }

  public isMultiThreaded(): boolean {
    return this.multiThreaded;
  }

  public terminate(): void {
    this.readyState = false;
    for (const cb of this.statusListeners) {
      cb('terminated', this.multiThreaded);
    }
  }

  public setReady(): void {
    this.readyState = true;
    for (const cb of this.statusListeners) {
      cb('ready', this.multiThreaded);
    }
  }

  public emitLine(line: string): void {
    for (const cb of this.lineListeners) {
      cb(line);
    }
  }
}

const WHITE_START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const BLACK_AFTER_E4_FEN = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const WHITE_AFTER_E5_FEN = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';

describe('EngineController', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('debounces rapid analyzePosition calls and only sends the latest FEN', () => {
    const transport = new MockUciTransport();
    transport.setReady();

    const controller = new EngineController({ transport, debounceMs: 50 });
    controller.analyzePosition(WHITE_START_FEN);
    vi.advanceTimersByTime(20);
    controller.analyzePosition(BLACK_AFTER_E4_FEN);
    vi.advanceTimersByTime(20);
    controller.analyzePosition(WHITE_AFTER_E5_FEN);

    // Not flushed yet
    expect(transport.sentCommands.filter((c) => c.startsWith('position '))).toHaveLength(0);

    vi.advanceTimersByTime(50);

    const positionCmds = transport.sentCommands.filter((c) => c.startsWith('position '));
    expect(positionCmds).toEqual([`position fen ${WHITE_AFTER_E5_FEN}`]);
    controller.destroy();
  });

  it('drops stale info and bestmove lines when a new search supersedes an in-flight search', () => {
    const transport = new MockUciTransport();
    transport.setReady();

    const controller = new EngineController({ transport, debounceMs: 50 });
    const received: EngineAnalysis[] = [];
    controller.onAnalysis((a) => received.push(a));

    const id1 = controller.analyzePosition(WHITE_START_FEN);
    vi.advanceTimersByTime(50);

    // Search 1 emits a valid line
    transport.emitLine('info depth 10 multipv 1 score cp 25 nodes 1000 pv e2e4');
    expect(received).toHaveLength(1);
    expect(received[0]?.searchId).toBe(id1);

    // User scrubs to position 2 while search 1 is still active
    const id2 = controller.analyzePosition(BLACK_AFTER_E4_FEN);
    expect(transport.sentCommands).toContain('stop');

    // Stale info lines arriving from search 1 before bestmove MUST be dropped
    transport.emitLine('info depth 11 multipv 1 score cp 99 nodes 2000 pv d2d4');
    expect(received).toHaveLength(1);

    // Stale bestmove from search 1 MUST NOT emit for search 1, and triggers search 2 once debounce elapsed
    vi.advanceTimersByTime(50);
    transport.emitLine('bestmove e2e4');
    expect(received).toHaveLength(1);

    // Now search 2 is in flight
    expect(transport.sentCommands).toContain(`position fen ${BLACK_AFTER_E4_FEN}`);

    // Black to move with score cp -30 => normalized to White's perspective (+30)
    transport.emitLine('info depth 12 multipv 1 score cp -30 nodes 1500 pv e7e5');
    expect(received).toHaveLength(2);
    expect(received[1]?.searchId).toBe(id2);
    expect(received[1]?.fen).toBe(BLACK_AFTER_E4_FEN);
    expect(received[1]?.lines[0]?.score).toEqual({ type: 'cp', value: 30 });

    controller.destroy();
  });

  it('aggregates MultiPV 1..3 sorted and supports switching MultiPV 3 -> 1', () => {
    const transport = new MockUciTransport();
    transport.setReady();

    const controller = new EngineController({ transport, debounceMs: 0, initialMultiPv: 3 });
    const received: EngineAnalysis[] = [];
    controller.onAnalysis((a) => received.push(a));

    controller.analyzePosition(WHITE_START_FEN);

    // Emit out-of-order MultiPV lines
    transport.emitLine('info depth 12 multipv 3 score cp 12 pv g1f3');
    transport.emitLine('info depth 12 multipv 1 score cp 35 pv e2e4 e7e5');
    transport.emitLine('info depth 12 multipv 2 score cp 28 pv d2d4 d7d5');

    const latest = received[received.length - 1]!;
    expect(latest.lines.map((l) => l.multipv)).toEqual([1, 2, 3]);
    expect(latest.lines[0]?.pv).toEqual(['e2e4', 'e7e5']);
    expect(latest.lines[1]?.score.value).toBe(28);
    expect(latest.lines[2]?.score.value).toBe(12);

    // Switch to MultiPV 1 while searching -> stops active search, then sets MultiPV 1 on bestmove
    controller.setMultiPv(1);
    expect(transport.sentCommands).toContain('stop');
    transport.emitLine('bestmove e2e4');
    expect(transport.sentCommands).toContain('setoption name MultiPV value 1');
    expect(controller.getMultiPv()).toBe(1);

    controller.destroy();
  });
});

it('rejects in-flight and subsequent searches when the transport shuts down', async () => {
  const transport = new MockUciTransport();
  const controller = new EngineController({ transport });
  transport.setReady();
  const pending = controller.evaluatePositionOnce(WHITE_START_FEN, 30000);
  transport.terminate();
  await expect(pending).rejects.toThrow('Engine unavailable');
  await expect(controller.evaluatePositionOnce(WHITE_START_FEN, 30000)).rejects.toThrow('Engine unavailable');
  controller.destroy();
});
