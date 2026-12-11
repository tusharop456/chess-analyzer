import type {
  DrillItem,
  DrillStatus,
  DrillTargetSide,
} from '../../core/analysis/drillManager';
import {
  IconExit,
  IconEye,
  IconHint,
  IconNext,
  IconRefresh,
  IconSkipForward,
} from '../Icons';

interface DrillPanelProps {
  currentItem: DrillItem | null;
  index: number;
  total: number;
  solvedCount: number;
  status: DrillStatus;
  message: string;
  targetSide: DrillTargetSide;
  onChangeTargetSide: (side: DrillTargetSide) => void;
  onHint: () => void;
  onReveal: () => void;
  onSkip: () => void;
  onNext: () => void;
  onRestart: () => void;
  onExit: () => void;
}

export function DrillPanel({
  currentItem,
  index,
  total,
  solvedCount,
  status,
  message,
  targetSide,
  onChangeTargetSide,
  onHint,
  onReveal,
  onSkip,
  onNext,
  onRestart,
  onExit,
}: DrillPanelProps) {
  const displayNumber = total > 0 ? Math.min(index + 1, total) : 0;

  return (
    <section
      className="tempered-glass panel-enter rounded-xl p-4"
      aria-label="Mistake drill mode"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
        <div>
          <span className="font-mono-tabular block text-[11px] font-semibold tracking-wider text-[#d4f854] uppercase">
            [// MISTAKE DRILL · {displayNumber} / {total}]
          </span>
          <p className="font-mono-tabular mt-0.5 text-[11px] text-[#a1a6b0]">
            Solved cleanly: {solvedCount}
          </p>
        </div>

        <button
          type="button"
          onClick={onExit}
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/14 bg-[#262421] px-3 py-1.5 text-xs font-semibold text-[#f5f7fa] transition-colors hover:border-red-400/40 hover:bg-red-500/15 hover:text-red-200 active:scale-[0.98]"
        >
          <IconExit className="h-3.5 w-3.5" />
          <span>Exit Drill</span>
        </button>
      </div>

      {/* Target side selector */}
      <div className="mt-3 flex items-center gap-1.5">
        {(['both', 'white', 'black'] as const).map((side) => (
          <button
            key={side}
            type="button"
            onClick={() => onChangeTargetSide(side)}
            className={`font-mono-tabular min-h-[36px] rounded-md px-3 py-1 text-[11px] font-semibold uppercase transition-colors ${
              targetSide === side
                ? 'bg-[#d4f854] text-[#161512]'
                : 'border border-white/12 bg-[#1c1a17] text-[#a1a6b0] hover:text-[#f5f7fa]'
            }`}
          >
            {side}
          </button>
        ))}
      </div>

      {currentItem && status !== 'completed' ? (
        <div className="mt-3 space-y-3">
          <div className="rounded-lg border border-white/10 bg-[#161512]/80 px-3 py-2.5">
            <p className="font-mono-tabular text-xs text-[#d7dae0]">
              Move {currentItem.moveNumber} ·{' '}
              <span className="capitalize">{currentItem.side}</span> played{' '}
              <strong
                className={
                  currentItem.classification === 'blunder' ? 'text-red-400' : 'text-amber-400'
                }
              >
                {currentItem.playedSan}
                {currentItem.classification === 'blunder' ? '??' : '?'}
              </strong>{' '}
              <span className="text-[#7c818c]">
                (-{currentItem.deltaW.toFixed(1)}% win)
              </span>
            </p>
          </div>

          <p
            data-testid="drill-feedback"
            className={`rounded-lg border px-3 py-2 text-xs font-medium ${
              status === 'passed'
                ? 'border-[#d4f854]/45 bg-[#d4f854]/12 text-[#d4f854]'
                : status === 'retry'
                  ? 'border-amber-400/40 bg-amber-500/12 text-amber-300'
                  : status === 'revealed'
                    ? 'border-sky-400/40 bg-sky-500/12 text-sky-300'
                    : 'border-white/10 bg-[#201e1b] text-[#f5f7fa]'
            }`}
          >
            {message}
          </p>

          <div className="flex flex-wrap items-center gap-2">
            {status === 'passed' || status === 'revealed' ? (
              <button
                type="button"
                onClick={onNext}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#d4f854] px-4 py-2 text-xs font-bold tracking-wide text-[#161512] uppercase transition-transform duration-150 hover:brightness-105 active:scale-[0.98]"
              >
                <span>{index + 1 >= total ? 'Finish Drills' : 'Next Drill'}</span>
                <IconNext className="h-3.5 w-3.5" />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onHint}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-white/14 bg-[#262421] px-3 py-2 text-xs font-semibold text-[#f5f7fa] transition-colors hover:border-white/30 active:scale-[0.98]"
                >
                  <IconHint className="h-3.5 w-3.5 text-[#d4f854]" />
                  <span>Hint</span>
                </button>
                <button
                  type="button"
                  onClick={onReveal}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-white/14 bg-[#262421] px-3 py-2 text-xs font-semibold text-[#d7dae0] transition-colors hover:border-white/30 active:scale-[0.98]"
                >
                  <IconEye className="h-3.5 w-3.5" />
                  <span>Reveal Best Move</span>
                </button>
                <button
                  type="button"
                  onClick={onSkip}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-white/12 bg-[#161512] px-3 py-2 text-xs font-medium text-[#a1a6b0] transition-colors hover:text-[#f5f7fa] active:scale-[0.98]"
                >
                  <IconSkipForward className="h-3.5 w-3.5" />
                  <span>Skip Mistake</span>
                </button>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="mt-3 space-y-3">
          <p className="rounded-lg border border-[#d4f854]/35 bg-[#d4f854]/10 px-3 py-2.5 text-xs font-medium text-[#d4f854]">
            {message}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {total > 0 && (
              <button
                type="button"
                onClick={onRestart}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#d4f854] px-3.5 py-2 text-xs font-bold text-[#161512] uppercase active:scale-[0.98]"
              >
                <IconRefresh className="h-3.5 w-3.5" />
                <span>Restart Drills</span>
              </button>
            )}
            <button
              type="button"
              onClick={onExit}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-white/14 bg-[#262421] px-3.5 py-2 text-xs font-semibold text-[#f5f7fa] hover:border-red-400/40 hover:bg-red-500/15 active:scale-[0.98]"
            >
              <IconExit className="h-3.5 w-3.5" />
              <span>Exit Drill</span>
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
