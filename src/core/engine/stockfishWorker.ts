export type TransportStatus = 'loading' | 'ready' | 'error' | 'terminated';

export interface UciTransport {
  send(command: string): void;
  onRawLine(callback: (line: string) => void): () => void;
  onStatusChange(callback: (status: TransportStatus, multiThreaded: boolean) => void): () => void;
  isReady(): boolean;
  isMultiThreaded(): boolean;
  terminate(): void;
}

export class StockfishWorkerClient implements UciTransport {
  private worker: Worker | null = null;
  private status: TransportStatus = 'loading';
  private multiThreaded = false;
  private ready = false;
  private uciOk = false;

  private lineListeners = new Set<(line: string) => void>();
  private statusListeners = new Set<(status: TransportStatus, multiThreaded: boolean) => void>();

  constructor(private readonly initialMultiPv: 1 | 3 = 3) {
    this.initWorker();
  }

  public isReady(): boolean {
    return this.ready;
  }

  public isMultiThreaded(): boolean {
    return this.multiThreaded;
  }

  public getStatus(): TransportStatus {
    return this.status;
  }

  public send(command: string): void {
    if (this.status === 'terminated' || this.status === 'error') {
      return;
    }
    this.worker?.postMessage(command);
  }

  public onRawLine(callback: (line: string) => void): () => void {
    this.lineListeners.add(callback);
    return () => {
      this.lineListeners.delete(callback);
    };
  }

  public onStatusChange(
    callback: (status: TransportStatus, multiThreaded: boolean) => void
  ): () => void {
    this.statusListeners.add(callback);
    callback(this.status, this.multiThreaded);
    return () => {
      this.statusListeners.delete(callback);
    };
  }

  private releaseWorker(): void {
    this.ready = false;
    if (this.worker) {
      this.worker.onmessage = null;
      this.worker.onerror = null;
      this.worker.terminate();
      this.worker = null;
    }
  }

  public terminate(): void {
    this.releaseWorker();
    this.setStatus('terminated');
    this.lineListeners.clear();
    this.statusListeners.clear();
  }

  private initWorker(): void {
    const isolated = typeof globalThis !== 'undefined' && Boolean((globalThis as { crossOriginIsolated?: boolean }).crossOriginIsolated);
    this.multiThreaded = isolated;

    const workerUrl = isolated
      ? '/stockfish/stockfish-19-lite.js'
      : '/stockfish/stockfish-19-lite-single.js';

    try {
      this.worker = new Worker(workerUrl);
      this.worker.onmessage = (event: MessageEvent<string>) => {
        if (typeof event.data === 'string') {
          this.handleMessage(event.data);
        }
      };
      this.worker.onerror = () => {
        this.releaseWorker();
        this.setStatus('error');
      };

      this.setStatus('loading');
      this.send('uci');
    } catch {
      this.releaseWorker();
      this.setStatus('error');
    }
  }

  private handleMessage(rawData: string): void {
    const lines = rawData.split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      this.processHandshake(trimmed);
      for (const listener of this.lineListeners) {
        listener(trimmed);
      }
    }
  }

  private processHandshake(line: string): void {
    if (line === 'uciok' && !this.uciOk) {
      this.uciOk = true;
      if (this.multiThreaded) {
        const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 2 : 2;
        const threads = Math.max(1, Math.min(4, cores));
        this.send(`setoption name Threads value ${threads}`);
      }
      this.send('setoption name Hash value 32');
      this.send(`setoption name MultiPV value ${this.initialMultiPv}`);
      this.send('isready');
      return;
    }

    if (line === 'readyok' && this.uciOk && !this.ready) {
      this.ready = true;
      this.setStatus('ready');
    }
  }

  private setStatus(next: TransportStatus): void {
    this.status = next;
    for (const listener of this.statusListeners) {
      listener(next, this.multiThreaded);
    }
  }
}
