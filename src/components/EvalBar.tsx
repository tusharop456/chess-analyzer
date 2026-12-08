import { formatEvalScore, scoreToWhitePercent, type NormalizedScore } from '../core/engine/uciParser';

interface EvalBarProps {
  score: NormalizedScore | null;
  orientation: 'white' | 'black';
  isSearching: boolean;
}

export function EvalBar({ score, orientation, isSearching }: EvalBarProps) {
  const effectiveScore: NormalizedScore = score ?? { type: 'cp', value: 0 };
  const whitePercent = scoreToWhitePercent(effectiveScore);
  const whiteFraction = whitePercent / 100;
  const label = score ? formatEvalScore(score) : '0.0';

  const whiteFavored =
    effectiveScore.type === 'mate' ? effectiveScore.value >= 0 : effectiveScore.value >= 0;

  // When orientation is 'white', White's bar grows from the bottom up.
  // When orientation is 'black', White's bar grows from the top down.
  const originClass = orientation === 'white' ? 'origin-bottom' : 'origin-top';
  const labelAtBottom =
    (orientation === 'white' && whiteFavored) || (orientation === 'black' && !whiteFavored);

  return (
    <div
      className="relative flex w-7 shrink-0 flex-col overflow-hidden rounded-md border border-white/15 bg-[#201e1b] select-none sm:w-8"
      aria-label={`Engine evaluation ${label}`}
      title={`Evaluation: ${label}`}
    >
      {/* Black base */}
      <div className="absolute inset-0 bg-[#1c1a17]" />

      {/* White advantage fill scaled smoothly on GPU */}
      <div
        className={`eval-bar-fill absolute inset-0 bg-[#eeece8] ${originClass}`}
        style={{ transform: `scaleY(${whiteFraction})` }}
      />

      {/* Active search pulse indicator line */}
      {isSearching && (
        <div
          className="absolute inset-x-0 top-1/2 h-[1px] -translate-y-1/2 bg-[#d4f854]/60"
          aria-hidden="true"
        />
      )}

      {/* Score label positioned in contrasting half */}
      <span
        className={`font-mono-tabular relative z-10 px-0.5 text-center text-[10px] font-bold tracking-tight ${
          labelAtBottom
            ? `mt-auto pb-1.5 ${whiteFavored ? 'text-[#161512]' : 'text-[#f5f7fa]'}`
            : `mb-auto pt-1.5 ${whiteFavored ? 'text-[#161512]' : 'text-[#f5f7fa]'}`
        }`}
      >
        {label}
      </span>
    </div>
  );
}
