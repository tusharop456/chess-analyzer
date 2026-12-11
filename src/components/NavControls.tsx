import type { ClassifiedMove, MoveClassification } from '../core/analysis/classifier';
import type { MoveNode } from '../core/chess/moveTree';
import {
  IconAlertTriangle,
  IconEnd,
  IconNext,
  IconPrev,
  IconStart,
} from './Icons';

const CLASSIFICATION_LABELS: Record<MoveClassification, { label: string; badgeClass: string }> = {
  best: { label: 'Best ★', badgeClass: 'bg-lime-400/15 text-lime-300 border-lime-400/35' },
  great: { label: 'Great !', badgeClass: 'bg-emerald-400/15 text-emerald-300 border-emerald-400/35' },
  brilliant: { label: 'Brilliant !!', badgeClass: 'bg-teal-400/15 text-teal-300 border-teal-400/35' },
  book: { label: 'Book', badgeClass: 'bg-white/10 text-[#d7dae0] border-white/15' },
  excellent: { label: 'Excellent', badgeClass: 'bg-lime-400/10 text-lime-200 border-lime-400/20' },
  good: { label: 'Good', badgeClass: 'bg-white/10 text-[#d7dae0] border-white/15' },
  inaccuracy: { label: 'Inaccuracy ?!', badgeClass: 'bg-sky-400/15 text-sky-300 border-sky-400/35' },
  mistake: { label: 'Mistake ?', badgeClass: 'bg-amber-400/15 text-amber-300 border-amber-400/40' },
  blunder: { label: 'Blunder ??', badgeClass: 'bg-red-400/15 text-red-300 border-red-400/40' },
};

interface ActiveMoveBannerProps {
  currentNode: MoveNode;
  classified?: ClassifiedMove;
  branchTotalPlies: number;
}

export function ActiveMoveBanner({
  currentNode,
  classified,
  branchTotalPlies,
}: ActiveMoveBannerProps) {
  const moveLabel =
    currentNode.ply === 0 || !currentNode.san
      ? 'Starting Position'
      : currentNode.moverColor === 'white'
        ? `Move ${currentNode.moveNumber}. ${currentNode.san}`
        : `Move ${currentNode.moveNumber}... ${currentNode.san}`;

  const clsMeta = classified ? CLASSIFICATION_LABELS[classified.classification] : null;

  return (
    <div
      data-testid="active-move-banner"
      className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#201e1b] px-3 py-1.5"
    >
      <div className="flex min-w-0 items-center gap-2">
        <span className="font-mono-tabular truncate text-xs font-semibold text-[#f5f7fa]">
          {moveLabel}
        </span>
        {clsMeta && (
          <span
            className={`font-mono-tabular shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-bold ${clsMeta.badgeClass}`}
          >
            {clsMeta.label}
          </span>
        )}
      </div>

      <span className="font-mono-tabular shrink-0 text-[11px] text-[#a1a6b0]">
        Ply {currentNode.ply}/{branchTotalPlies}
      </span>
    </div>
  );
}

interface NavControlsProps {
  atStart: boolean;
  hasNext: boolean;
  hasNextMistake: boolean;
  onStart: () => void;
  onPrev: () => void;
  onNext: () => void;
  onEnd: () => void;
  onNextMistake?: () => void;
  size?: 'compact' | 'thumb';
}

export function NavControls({
  atStart,
  hasNext,
  hasNextMistake,
  onStart,
  onPrev,
  onNext,
  onEnd,
  onNextMistake,
  size = 'compact',
}: NavControlsProps) {
  const minHeightClass = size === 'thumb' ? 'min-h-[44px]' : 'min-h-[38px]';
  const secondaryBtn =
    `inline-flex items-center justify-center gap-1 rounded-lg border border-white/14 bg-[#262421] px-2 text-xs font-semibold text-[#f5f7fa] transition-transform duration-150 hover:border-white/30 hover:bg-[#312e2a] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-35 ${minHeightClass}`;
  const primaryBtn =
    `inline-flex items-center justify-center gap-1 rounded-lg bg-[#d4f854] px-2.5 text-xs font-bold text-[#161512] transition-transform duration-150 hover:brightness-105 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-35 ${minHeightClass}`;

  return (
    <div className="space-y-1.5">
      <div className="grid grid-cols-4 gap-1.5">
        <button
          type="button"
          onClick={onStart}
          disabled={atStart}
          aria-label="Start — jump to initial position"
          title="Start (Home)"
          className={secondaryBtn}
        >
          <IconStart className="h-3.5 w-3.5 shrink-0" />
          <span>Start</span>
        </button>

        <button
          type="button"
          onClick={onPrev}
          disabled={atStart}
          aria-label="Prev — previous move"
          title="Previous move (Left Arrow)"
          className={secondaryBtn}
        >
          <IconPrev className="h-3.5 w-3.5 shrink-0" />
          <span>Prev</span>
        </button>

        <button
          type="button"
          onClick={onNext}
          disabled={!hasNext}
          aria-label="Next — next move"
          title="Next move (Right Arrow)"
          className={primaryBtn}
        >
          <span>Next</span>
          <IconNext className="h-3.5 w-3.5 shrink-0" />
        </button>

        <button
          type="button"
          onClick={onEnd}
          disabled={!hasNext}
          aria-label="End — jump to final move"
          title="End (End)"
          className={secondaryBtn}
        >
          <span>End</span>
          <IconEnd className="h-3.5 w-3.5 shrink-0" />
        </button>
      </div>

      {onNextMistake && (
        <button
          type="button"
          onClick={onNextMistake}
          disabled={!hasNextMistake}
          aria-label="Next Mistake — jump to next mistake or blunder"
          title="Jump to next mistake or blunder"
          className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-lg border border-amber-400/35 bg-amber-500/12 px-3 text-xs font-semibold text-amber-200 transition-transform duration-150 hover:bg-amber-500/20 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-35"
        >
          <IconAlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>Next Mistake</span>
        </button>
      )}
    </div>
  );
}
