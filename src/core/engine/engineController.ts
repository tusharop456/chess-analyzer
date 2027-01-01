import { analysisPositionCommand, type SearchHistory } from './searchHistory';
import {
  StockfishWorkerClient,
  type TransportStatus,
  type UciTransport,
} from './stockfishWorker';
import {
  parseBestmoveLine,
  parseUciInfoLine,
  type NormalizedScore,
} from './uciParser';

export type EngineControllerStatus = 'loading' | 'ready' | 'searching' | 'error' | 'terminated';

export interface EngineLine {
  multipv: number;
  depth: number;
  seldepth?: number;
  score: NormalizedScore;
  nodes?: number;
  nps?: number;
  timeMs?: number;
  pv: string[];
}

export interface EngineAnalysis {
  searchId: number;
  fen: string;
  lines: EngineLine[];
  bestmove?: string;
}

export interface AnalyzeOptions {
  history?: SearchHistory;
  depth?: number;
  movetime?: number;
  nodes?: number;
}

export interface EngineControllerOptions {
  transport?: UciTransport;
  debounceMs?: number;
  initialMultiPv?: 1 | 3;
}

export interface SingleEvalResult {
  fen: string;
  score: NormalizedScore;
  bestMoveUci: string | null;
  bestPvUci: string[];
  depth: number;
  nodes: number;
}

interface PendingOneShot {
  searchId: number;
  fen: string;
  targetNodes: number;
  lastLine: EngineLine | null;
  resolve: (result: SingleEvalResult) => void;
  reject: (err: Error) => void;
  cleanupSignal?: () => void;
}

interface PendingSearch {
  history?: SearchHistory;
  searchId: number;
  fen: string;
  goCommand: string;
}

const DEFAULT_DEPTH = 16;
const DEFAULT_DEBOUNCE_MS = 50;

export class EngineController {
  private readonly transport: UciTransport;
  private readonly debounceMs: number;
  private multiPv: 1 | 3;

  private transportStatus: TransportStatus = 'loading';
  private multiThreaded = false;
  private status: EngineControllerStatus = 'loading';

  private latestSearchId = 0;
  private inFlightSearchId: number | null = null;
  private inFlightFen = '';
  private awaitingStopBestmove = false;
  private multiPvDirty = false;
  private pendingSearch: PendingSearch | null = null;
  private pendingOneShot: PendingOneShot | null = null;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;

  private activeLines = new Map<number, EngineLine>();

  private analysisListeners = new Set<(analysis: EngineAnalysis) => void>();
  private statusListeners = new Set<
    (status: EngineControllerStatus, multiThreaded: boolean) => void
  >();

  private unsubRawLine: () => void;
  private unsubTransportStatus: () => void;

  constructor(options: EngineControllerOptions = {}) {
    this.multiPv = options.initialMultiPv ?? 3;
    this.debounceMs = options.debounceMs ?? DEFAULT_DEBOUNCE_MS;
    this.transport = options.transport ?? new StockfishWorkerClient(this.multiPv);

    this.unsubRawLine = this.transport.onRawLine((line) => this.handleUciLine(line));
    this.unsubTransportStatus = this.transport.onStatusChange((status, mt) => {
      this.transportStatus = status;
      this.multiThreaded = mt;
      this.handleTransportStatus(status);
    });
  }

  public getStatus(): EngineControllerStatus {
    return this.status;
  }

  public getMultiPv(): 1 | 3 {
    return this.multiPv;
  }

  public isMultiThreaded(): boolean {
    return this.multiThreaded;
  }

  public onAnalysis(callback: (analysis: EngineAnalysis) => void): () => void {
    this.analysisListeners.add(callback);
    return () => {
      this.analysisListeners.delete(callback);
    };
  }

  public onStatusChange(
    callback: (status: EngineControllerStatus, multiThreaded: boolean) => void
  ): () => void {
    this.statusListeners.add(callback);
    callback(this.status, this.multiThreaded);
    return () => {
      this.statusListeners.delete(callback);
    };
  }

  /**
   * Configures MultiPV count (1 or 3). Stops any active search before updating the UCI option.
   */
  public setMultiPv(count: 1 | 3): void {
    if (this.multiPv === count) return;
    this.multiPv = count;
    this.activeLines.clear();
    this.multiPvDirty = true;

    if (this.inFlightSearchId !== null) {
      this.latestSearchId += 1;
      if (!this.awaitingStopBestmove) {
        this.awaitingStopBestmove = true;
        this.transport.send('stop');
      }
      return;
    }

    if (this.transport.isReady()) {
      this.transport.send(`setoption name MultiPV value ${count}`);
      this.multiPvDirty = false;
    }
  }

  /**
   * Schedules analysis for a FEN position with debounce and searchId stale-line protection.
   * Returns the assigned searchId.
   */
  public analyzePosition(fen: string, options?: AnalyzeOptions): number {
    if (this.status === 'terminated' || this.status === 'error') {
      return this.latestSearchId;
    }

    const searchId = ++this.latestSearchId;
    const goCommand = this.buildGoCommand(options);

    // Immediately stop any active in-flight search so stale `info` lines are dropped without delay.
    this.rejectOneShot(new Error('Search superseded by analyzePosition'));
    if (this.inFlightSearchId !== null && !this.awaitingStopBestmove) {
      this.awaitingStopBestmove = true;
      this.transport.send('stop');
    }

    if (this.debounceTimer !== null) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }

    const dispatch = () => {
      this.debounceTimer = null;
      if (searchId !== this.latestSearchId) {
        return;
      }

      this.pendingSearch = { searchId, fen, goCommand, history: options?.history };
      this.tryFlushPendingSearch();
    };

    if (this.debounceMs <= 0) {
      dispatch();
    } else {
      this.debounceTimer = setTimeout(dispatch, this.debounceMs);
    }

    return searchId;
  }

  /**
   * One-shot MultiPV 1 evaluation capped by node count, resolving on `bestmove`.
   */
  public evaluatePositionOnce(
    fen: string,
    nodes: number,
    signal?: AbortSignal,
    history?: SearchHistory
  ): Promise<SingleEvalResult> {
    if (this.transportStatus === 'error' || this.transportStatus === 'terminated') {
      return Promise.reject(new Error('Engine unavailable'));
    }
    if (signal?.aborted) {
      return Promise.reject(new Error('Evaluation aborted'));
    }
    if (this.status === 'terminated' || this.status === 'error') {
      return Promise.reject(new Error(`Engine unavailable (${this.status})`));
    }

    if (this.debounceTimer !== null) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }

    this.rejectOneShot(new Error('Evaluation superseded'));

    if (this.multiPv !== 1) {
      this.multiPv = 1;
      this.multiPvDirty = true;
    }

    const searchId = ++this.latestSearchId;
    const targetNodes = Math.max(1, Math.floor(nodes));
    this.activeLines.clear();

    if (this.inFlightSearchId !== null && !this.awaitingStopBestmove) {
      this.awaitingStopBestmove = true;
      this.transport.send('stop');
    }

    return new Promise<SingleEvalResult>((resolve, reject) => {
      const oneShot: PendingOneShot = {
        searchId,
        fen,
        targetNodes,
        lastLine: null,
        resolve,
        reject,
      };

      if (signal) {
        const onAbort = () => {
          if (this.pendingOneShot?.searchId === searchId) {
            this.rejectOneShot(new Error('Evaluation aborted'));
            this.stop();
          }
        };
        signal.addEventListener('abort', onAbort, { once: true });
        oneShot.cleanupSignal = () => signal.removeEventListener('abort', onAbort);
      }

      this.pendingOneShot = oneShot;
      this.pendingSearch = {
        searchId,
        fen,
        history,
        goCommand: `go nodes ${targetNodes}`,
      };
      this.tryFlushPendingSearch();
    });
  }

  public stop(): void {
    this.latestSearchId += 1;
    this.pendingSearch = null;
    this.rejectOneShot(new Error('Evaluation stopped'));

    if (this.debounceTimer !== null) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }

    if (this.inFlightSearchId !== null && !this.awaitingStopBestmove) {
      this.awaitingStopBestmove = true;
      this.transport.send('stop');
    } else if (this.inFlightSearchId === null && this.transportStatus === 'ready') {
      this.setStatus('ready');
    }
  }

  public destroy(): void {
    this.latestSearchId += 1;
    this.pendingSearch = null;
    this.rejectOneShot(new Error('Engine destroyed'));
    this.inFlightSearchId = null;
    this.awaitingStopBestmove = false;
    this.activeLines.clear();

    if (this.debounceTimer !== null) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }

    this.unsubRawLine();
    this.unsubTransportStatus();
    this.transportStatus = 'terminated';
    this.transport.terminate();
    this.setStatus('terminated');
  }

  private handleTransportStatus(transportStatus: TransportStatus): void {
    if (transportStatus === 'loading') {
      this.setStatus('loading');
      return;
    }
    if (transportStatus === 'error' || transportStatus === 'terminated') {
      this.pendingSearch = null;
      this.inFlightSearchId = null;
      this.rejectOneShot(new Error('Engine unavailable'));
    }
    if (transportStatus === 'error') {
      this.setStatus('error');
      return;
    }
    if (transportStatus === 'terminated') {
      this.setStatus('terminated');
      return;
    }

    if (transportStatus === 'ready') {
      this.transport.send(`setoption name MultiPV value ${this.multiPv}`);
      this.multiPvDirty = false;
      this.tryFlushPendingSearch();
      if (this.inFlightSearchId === null) {
        this.setStatus('ready');
      }
    }
  }

  private tryFlushPendingSearch(): void {
    if (!this.transport.isReady()) {
      return;
    }
    if (this.inFlightSearchId !== null || !this.pendingSearch) {
      return;
    }

    const next = this.pendingSearch;
    this.pendingSearch = null;

    if (next.searchId !== this.latestSearchId) {
      return;
    }

    this.inFlightSearchId = next.searchId;
    this.inFlightFen = next.fen;
    this.awaitingStopBestmove = false;
    this.activeLines.clear();
    this.setStatus('searching');

    this.transport.send(analysisPositionCommand(next.fen, next.history));
    this.transport.send(next.goCommand);
  }

  private handleUciLine(line: string): void {
    if (line.startsWith('bestmove ')) {
      const finishedSearchId = this.inFlightSearchId;
      const finishedFen = this.inFlightFen;
      const bestmove = parseBestmoveLine(line);

      this.inFlightSearchId = null;
      this.awaitingStopBestmove = false;

      if (this.multiPvDirty && this.transport.isReady()) {
        this.transport.send(`setoption name MultiPV value ${this.multiPv}`);
        this.multiPvDirty = false;
      }

      if (
        finishedSearchId !== null &&
        this.pendingOneShot &&
        this.pendingOneShot.searchId === finishedSearchId &&
        finishedSearchId === this.latestSearchId
      ) {
        const oneShot = this.pendingOneShot;
        this.pendingOneShot = null;
        oneShot.cleanupSignal?.();
        const line = oneShot.lastLine;
        const resolvedBest = bestmove ?? line?.pv[0] ?? null;
        const bestPvUci = (line?.pv && line.pv.length > 0 ? line.pv : resolvedBest ? [resolvedBest] : []).slice(0, 6);
        oneShot.resolve({
          fen: finishedFen,
          score: line?.score ?? { type: 'cp', value: 0 },
          bestMoveUci: resolvedBest,
          bestPvUci,
          depth: line?.depth ?? 0,
          nodes: line?.nodes ?? oneShot.targetNodes,
        });
      }

      // Only emit bestmove if this search was NOT superseded by a newer searchId.
      if (
        finishedSearchId !== null &&
        finishedSearchId === this.latestSearchId &&
        this.activeLines.size > 0
      ) {
        this.emitAnalysis({
          searchId: finishedSearchId,
          fen: finishedFen,
          lines: this.getSortedLines(),
          bestmove: bestmove ?? undefined,
        });
      }

      if (this.pendingSearch && this.pendingSearch.searchId === this.latestSearchId) {
        this.tryFlushPendingSearch();
      } else if (this.transportStatus === 'ready') {
        this.setStatus('ready');
      }
      return;
    }

    if (!line.startsWith('info ')) {
      return;
    }

    // Drop any `info` line if no search is active, if we are stopping, or if searchId is stale.
    if (
      this.inFlightSearchId === null ||
      this.awaitingStopBestmove ||
      this.inFlightSearchId !== this.latestSearchId
    ) {
      return;
    }

    const parsed = parseUciInfoLine(line, this.inFlightFen);
    if (!parsed || parsed.multipv > this.multiPv) {
      return;
    }

    const engineLine: EngineLine = {
      multipv: parsed.multipv,
      depth: parsed.depth,
      seldepth: parsed.seldepth,
      score: parsed.score,
      nodes: parsed.nodes,
      nps: parsed.nps,
      timeMs: parsed.timeMs,
      pv: parsed.pv,
    };

    this.activeLines.set(parsed.multipv, engineLine);
    if (
      parsed.multipv === 1 &&
      this.pendingOneShot &&
      this.pendingOneShot.searchId === this.inFlightSearchId
    ) {
      this.pendingOneShot.lastLine = engineLine;
    }
    this.emitAnalysis({
      searchId: this.inFlightSearchId,
      fen: this.inFlightFen,
      lines: this.getSortedLines(),
    });
  }

  private rejectOneShot(err: Error): void {
    if (!this.pendingOneShot) return;
    const pending = this.pendingOneShot;
    this.pendingOneShot = null;
    pending.cleanupSignal?.();
    pending.reject(err);
  }

  private getSortedLines(): EngineLine[] {
    return Array.from(this.activeLines.values()).sort((a, b) => a.multipv - b.multipv);
  }

  private buildGoCommand(options?: AnalyzeOptions): string {
    if (options?.nodes && options.nodes > 0) {
      return `go nodes ${Math.floor(options.nodes)}`;
    }
    if (options?.movetime && options.movetime > 0) {
      return `go movetime ${Math.floor(options.movetime)}`;
    }
    if (options?.depth && options.depth > 0) {
      return `go depth ${Math.floor(options.depth)}`;
    }
    return `go depth ${DEFAULT_DEPTH}`;
  }

  private emitAnalysis(analysis: EngineAnalysis): void {
    for (const listener of this.analysisListeners) {
      listener(analysis);
    }
  }

  private setStatus(next: EngineControllerStatus): void {
    this.status = next;
    for (const listener of this.statusListeners) {
      listener(next, this.multiThreaded);
    }
  }
}
