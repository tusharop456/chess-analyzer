import type { MoveClassification } from '../../core/analysis/classifier';
import type { MoveExplanation } from '../../core/analysis/explainer';
import { IconEye, IconNext, IconPrev, IconRefresh } from '../Icons';

interface MoveExplanationCardProps {
  explanation: MoveExplanation;
  classification: MoveClassification;
  followUpActive: boolean;
  followUpStep: number;
  followUpTotal: number;
  onShowFollowUp: () => void;
  onStepFollowUp: (delta: number) => void;
  onBackToGame: () => void;
}

const ACCENT_BORDER: Record<MoveClassification, string> = {
  brilliant: 'border-[#26C2A3]/45',
  great: 'border-[#5C8BB0]/45',
  best: 'border-[#96BC4B]/40',
  book: 'border-[#A88865]/40',
  excellent: 'border-[#96BC4B]/30',
  good: 'border-white/14',
  inaccuracy: 'border-[#F7C631]/45',
  mistake: 'border-[#E68A2E]/50',
  blunder: 'border-[#CA3431]/55',
};

export function MoveExplanationCard({
  explanation,
  classification,
  followUpActive,
  followUpStep,
  followUpTotal,
  onShowFollowUp,
  onStepFollowUp,
  onBackToGame,
}: MoveExplanationCardProps) {
  const hasFollowUp = explanation.followUpUci.length > 0;

  return (
    <section
      data-testid="move-explanation-card"
      aria-label="Move explanation"
      className={`tempered-glass panel-enter rounded-xl border p-3.5 ${ACCENT_BORDER[classification]}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="font-mono-tabular text-xs font-bold text-[#f5f7fa] sm:text-sm">
            {explanation.headline}
          </h2>
          <p
            data-testid="move-explanation-detail"
            className="mt-1 text-xs leading-relaxed text-[#d7dae0]"
          >
            {explanation.detail}
          </p>
        </div>
      </div>

      {explanation.followUpSan.length > 0 && (
        <p className="font-mono-tabular mt-2 truncate rounded-md border border-white/10 bg-[#161512]/80 px-2.5 py-1.5 text-[11px] text-[#a1a6b0]">
          <span className="font-semibold text-[#f5f7fa]">
            {classification === 'inaccuracy' ||
            classification === 'mistake' ||
            classification === 'blunder'
              ? 'Best: '
              : 'Line: '}
          </span>
          {explanation.followUpSan.join(' ')}
        </p>
      )}

      {hasFollowUp && (
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          {!followUpActive ? (
            <button
              type="button"
              onClick={onShowFollowUp}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#d4f854] px-3 py-1.5 text-xs font-bold text-[#161512] transition-transform duration-150 hover:brightness-105 active:scale-[0.98]"
            >
              <IconEye className="h-3.5 w-3.5" />
              <span>Show Follow-Up</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onStepFollowUp(-1)}
                disabled={followUpStep <= 0}
                className="inline-flex min-h-[38px] items-center gap-1 rounded-lg border border-white/14 bg-[#262421] px-2.5 py-1.5 text-xs font-semibold text-[#f5f7fa] disabled:opacity-35"
              >
                <IconPrev className="h-3.5 w-3.5" />
                <span>Prev</span>
              </button>
              <button
                type="button"
                onClick={() => onStepFollowUp(1)}
                disabled={followUpStep >= followUpTotal}
                className="inline-flex min-h-[38px] items-center gap-1 rounded-lg bg-[#d4f854] px-3 py-1.5 text-xs font-bold text-[#161512] disabled:opacity-35"
              >
                <span>Next ({followUpStep}/{followUpTotal})</span>
                <IconNext className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onBackToGame}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/14 bg-[#201e1b] px-3 py-1.5 text-xs font-semibold text-[#f5f7fa] hover:border-white/30"
              >
                <IconRefresh className="h-3.5 w-3.5" />
                <span>Back to Game</span>
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
