import { useMemo } from 'react';
import { formatPvAsSan } from '../core/chess/gameManager';
import type { EngineAnalysis, EngineControllerStatus } from '../core/engine/engineController';
import { formatEvalScore } from '../core/engine/uciParser';

interface EngineHeaderProps {
  fen: string;
  analysis: EngineAnalysis | null;
  status: EngineControllerStatus;
  multiThreaded: boolean;
  multiPv: 1 | 3;
  isGameOver: boolean;
  outcomeText: string | null;
  drillActive?: boolean;
  compact?: boolean;
  onPlayUci: (uci: string) => void;
}

export function EngineHeader({
  fen,
  analysis,
  status,
  multiThreaded,
  multiPv,
  isGameOver,
  outcomeText,
  drillActive = false,
  compact = false,
  onPlayUci,
}: EngineHeaderProps) {
  const linesWithSan = useMemo(() => {
    if (!analysis) return [];
    return analysis.lines.map((line) => ({
      ...line,
      sanLine: formatPvAsSan(fen, line.pv, 8),
      firstMoveUci: line.pv[0] ?? null,
    }));
  }, [fen, analysis]);

  const topLine = linesWithSan[0] ?? null;
  const npsDisplay =
    topLine?.nps !== undefined ? `${Math.round(topLine.nps / 1000)} kn/s` : null;

  if (compact) {
    const scoreLabel = topLine ? formatEvalScore(topLine.score) : '0.0';
    const isPositive =
      topLine && (topLine.score.type === 'mate' ? topLine.score.value >= 0 : topLine.score.value >= 25);
    const isNegative =
      topLine && (topLine.score.type === 'mate' ? topLine.score.value < 0 : topLine.score.value <= -25);

    return (
      <section
        className="tempered-glass flex items-center gap-2 rounded-lg px-2.5 py-1.5"
        aria-label="Compact engine telemetry"
      >
        <span
          className={`inline-block h-2 w-2 shrink-0 rounded-full ${
            status === 'searching'
              ? 'bg-[#d4f854] shadow-[0_0_6px_#d4f854]'
              : status === 'error'
                ? 'bg-red-400'
                : status === 'loading'
                  ? 'bg-amber-400'
                  : 'bg-emerald-400'
          }`}
          aria-hidden="true"
        />

        <span
          className={`font-mono-tabular shrink-0 rounded px-1.5 py-0.5 text-xs font-bold ${
            drillActive
              ? 'border border-white/15 bg-[#201e1b] text-[#a1a6b0]'
              : isPositive
                ? 'bg-[#eeece8] text-[#161512]'
                : isNegative
                  ? 'border border-white/15 bg-[#161512] text-[#f5f7fa]'
                  : 'border border-white/10 bg-[#201e1b] text-[#f5f7fa]'
          }`}
        >
          {drillActive ? 'DRILL' : scoreLabel}
        </span>

        <span className="font-mono-tabular min-w-0 flex-1 truncate text-xs text-[#d7dae0]">
          {drillActive
            ? 'Engine lines hidden during drill'
            : isGameOver && outcomeText
              ? outcomeText
              : topLine?.sanLine || (status === 'loading' ? 'Starting Stockfish...' : 'Analyzing...')}
        </span>

        <span className="font-mono-tabular shrink-0 rounded border border-white/10 bg-[#161512] px-1.5 py-0.5 text-[10px] font-semibold text-[#a1a6b0]">
          {multiThreaded ? 'MT WASM' : '1T WASM'}
          {topLine && !drillActive ? ` · d${topLine.depth}` : ''}
        </span>
      </section>
    );
  }

  return (
    <section
      className="tempered-glass panel-enter rounded-xl p-4"
      aria-label="Stockfish engine telemetry"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
        <div className="flex items-center gap-2.5">
          <span
            className={`inline-block h-2 w-2 rounded-full ${
              status === 'searching'
                ? 'bg-[#d4f854] shadow-[0_0_8px_#d4f854]'
                : status === 'error'
                  ? 'bg-red-400'
                  : status === 'loading'
                    ? 'bg-amber-400'
                    : 'bg-emerald-400'
            }`}
            aria-hidden="true"
          />
          <span className="font-mono-tabular text-[11px] font-semibold tracking-wider text-[#a1a6b0] uppercase">
            [// STOCKFISH 19 LITE · {multiThreaded ? 'MT WASM' : '1T WASM'} · PV {multiPv}]
          </span>
        </div>

        <div className="font-mono-tabular flex items-center gap-3 text-xs text-[#a1a6b0]">
          <span>
            Depth{' '}
            <strong data-testid="engine-depth" className="text-[#f5f7fa]">
              {topLine ? `${topLine.depth}` : '—'}
            </strong>
          </span>
          {npsDisplay && <span className="hidden sm:inline">· {npsDisplay}</span>}
        </div>
      </div>

      <div className="mt-3 space-y-1.5">
        {drillActive ? (
          <p
            data-testid="engine-drill-hidden"
            className="font-mono-tabular py-1 text-xs text-[#a1a6b0]"
          >
            Engine lines hidden during mistake drills.
          </p>
        ) : isGameOver && outcomeText ? (
          <p className="font-mono-tabular py-1 text-sm font-medium text-[#d4f854]">
            Game Over — {outcomeText}
          </p>
        ) : linesWithSan.length > 0 ? (
          linesWithSan.map((line) => {
            const scoreLabel = formatEvalScore(line.score);
            const isPositive =
              line.score.type === 'mate' ? line.score.value >= 0 : line.score.value >= 25;
            const isNegative =
              line.score.type === 'mate' ? line.score.value < 0 : line.score.value <= -25;
            const isPrimary = line.multipv === 1;

            return (
              <button
                key={line.multipv}
                type="button"
                disabled={!line.firstMoveUci}
                onClick={() => line.firstMoveUci && onPlayUci(line.firstMoveUci)}
                title={
                  line.firstMoveUci
                    ? `Click to play ${line.sanLine.split(' ').slice(0, 2).join(' ')}`
                    : line.sanLine
                }
                className={`group flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors ${
                  isPrimary
                    ? 'bg-white/[0.04] hover:bg-white/[0.09]'
                    : 'hover:bg-white/[0.06]'
                } disabled:cursor-default`}
              >
                <span className="font-mono-tabular w-4 shrink-0 text-[10px] font-semibold text-[#7c818c]">
                  #{line.multipv}
                </span>
                <span
                  className={`font-mono-tabular w-12 shrink-0 rounded px-1.5 py-0.5 text-center text-xs font-bold tracking-tight ${
                    isPositive
                      ? 'bg-[#eeece8] text-[#161512]'
                      : isNegative
                        ? 'border border-white/15 bg-[#161512] text-[#f5f7fa]'
                        : 'border border-white/10 bg-[#201e1b] text-[#f5f7fa]'
                  }`}
                >
                  {scoreLabel}
                </span>
                <span
                  data-testid={isPrimary ? 'engine-pv-1' : `engine-pv-${line.multipv}`}
                  className={`font-mono-tabular min-w-0 flex-1 truncate text-xs ${
                    isPrimary
                      ? 'font-medium text-[#f5f7fa]'
                      : 'text-[#b5bac4] group-hover:text-[#f5f7fa]'
                  }`}
                >
                  {line.sanLine || '...'}
                </span>
              </button>
            );
          })
        ) : (
          <p className="font-mono-tabular py-1 text-xs text-[#a1a6b0]">
            {status === 'loading'
              ? 'Initializing Stockfish WASM worker...'
              : status === 'error'
                ? 'Engine worker failed to initialize.'
                : 'Analyzing position...'}
          </p>
        )}
      </div>
    </section>
  );
}
