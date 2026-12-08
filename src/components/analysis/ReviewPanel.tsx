import type { ReviewProgress } from '../../core/analysis/batchReviewer';
import type { GameReviewSummary, SideSummary } from '../../core/analysis/classifier';
import type { DetectedOpening } from '../../core/analysis/openingBook';

interface ReviewPanelProps {
  opening: DetectedOpening | null;
  isReviewing: boolean;
  progress: ReviewProgress | null;
  summary: GameReviewSummary | null;
  whiteName: string;
  blackName: string;
  hasMoves: boolean;
  mistakeCount: number;
  isSaved: boolean;
  onStartReview: () => void;
  onCancelReview: () => void;
  onStartDrill: () => void;
  onSaveToVault: () => void;
}

function SideAccuracyCard({
  label,
  sideColor,
  stats,
}: {
  label: string;
  sideColor: 'white' | 'black';
  stats: SideSummary;
}) {
  return (
    <div className="rounded-lg border border-white/10 bg-[#161512]/80 px-3 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`inline-block h-2.5 w-2.5 shrink-0 rounded-sm border border-white/25 ${
              sideColor === 'white' ? 'bg-[#eeece8]' : 'bg-[#262421]'
            }`}
            aria-hidden="true"
          />
          <span className="truncate text-xs font-medium text-[#d7dae0]" title={label}>
            {label}
          </span>
        </div>
        <span
          data-testid={`accuracy-${sideColor}`}
          className="font-mono-tabular text-base font-bold text-[#f5f7fa]"
        >
          {stats.accuracy.toFixed(1)}%
        </span>
      </div>

      <div className="font-mono-tabular mt-2 flex items-center gap-3 text-[11px] text-[#a1a6b0]">
        <span className="text-sky-400" title="Inaccuracies">
          ?! {stats.counts.inaccuracy}
        </span>
        <span className="text-amber-400" title="Mistakes">
          ? {stats.counts.mistake}
        </span>
        <span className="text-red-400" title="Blunders">
          ?? {stats.counts.blunder}
        </span>
      </div>
    </div>
  );
}

export function ReviewPanel({
  opening,
  isReviewing,
  progress,
  summary,
  whiteName,
  blackName,
  hasMoves,
  mistakeCount,
  isSaved,
  onStartReview,
  onCancelReview,
  onStartDrill,
  onSaveToVault,
}: ReviewPanelProps) {
  const ratio =
    progress && progress.total > 0
      ? Math.max(0, Math.min(1, progress.completed / progress.total))
      : 0;

  return (
    <section
      className="tempered-glass panel-enter rounded-xl p-4"
      aria-label="Game review summary"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <span className="font-mono-tabular block text-[11px] font-semibold tracking-wider text-[#a1a6b0] uppercase">
            [// GAME REVIEW]
          </span>
          {opening ? (
            <p
              data-testid="opening-name"
              className="mt-0.5 truncate text-xs font-medium text-[#f5f7fa]"
              title={`${opening.eco} ${opening.name}`}
            >
              <span className="font-mono-tabular mr-1.5 rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#d4f854]">
                {opening.eco}
              </span>
              {opening.name}
            </p>
          ) : (
            <p data-testid="opening-name" className="mt-0.5 text-xs text-[#7c818c]">
              No standard ECO opening matched
            </p>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {!isReviewing && hasMoves && (
            <button
              type="button"
              onClick={onSaveToVault}
              className="rounded-lg border border-white/12 bg-[#201e1b] px-2.5 py-2 text-[11px] font-medium text-[#d7dae0] transition-colors hover:border-white/25 hover:text-[#f5f7fa]"
            >
              {isSaved ? 'Saved' : 'Save'}
            </button>
          )}

          {isReviewing ? (
            <button
              type="button"
              onClick={onCancelReview}
              className="rounded-lg border border-red-400/40 bg-red-500/15 px-3.5 py-2 text-xs font-bold tracking-wide text-red-200 uppercase transition-colors hover:bg-red-500/25"
            >
              Cancel
            </button>
          ) : (
            <button
              type="button"
              disabled={!hasMoves}
              onClick={onStartReview}
              className="rounded-lg bg-[#d4f854] px-3.5 py-2 text-xs font-bold tracking-wide text-[#161512] uppercase transition-transform duration-150 hover:brightness-105 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {summary ? 'Re-Review' : 'Review Game'}
            </button>
          )}
        </div>
      </div>

      {isReviewing && progress && (
        <div className="mt-3 space-y-1.5">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full w-full origin-left bg-[#d4f854] transition-transform duration-200 ease-out"
              style={{ transform: `scaleX(${ratio})` }}
            />
          </div>
          <div className="font-mono-tabular flex items-center justify-between text-[11px] text-[#a1a6b0]">
            <span>
              Evaluating {progress.completed}/{progress.total} positions...
            </span>
            <span>{progress.cachedHits} cached</span>
          </div>
        </div>
      )}

      {summary && !isReviewing && (
        <div className="mt-3 space-y-2.5">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <SideAccuracyCard label={whiteName} sideColor="white" stats={summary.white} />
            <SideAccuracyCard label={blackName} sideColor="black" stats={summary.black} />
          </div>

          {mistakeCount >= 1 && (
            <button
              type="button"
              onClick={onStartDrill}
              className="w-full rounded-lg border border-[#d4f854]/45 bg-[#d4f854]/12 px-3 py-2 text-xs font-bold tracking-wide text-[#d4f854] uppercase transition-colors hover:bg-[#d4f854]/20"
            >
              Retry Mistakes ({mistakeCount})
            </button>
          )}
        </div>
      )}
    </section>
  );
}
