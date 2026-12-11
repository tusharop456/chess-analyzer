import type { SquareName } from 'chessops/types';
import type { MoveClassification } from '../../core/analysis/classifier';

interface MoveBadgeOverlayProps {
  square?: SquareName;
  classification?: MoveClassification;
  orientation: 'white' | 'black';
}

interface BadgeVisual {
  bg: string;
  fg: string;
  glyph: string;
  isBook?: boolean;
  label: string;
}

const BADGE_VISUALS: Partial<Record<MoveClassification, BadgeVisual>> = {
  brilliant: { bg: '#26C2A3', fg: '#0B1312', glyph: '!!', label: 'Brilliant move' },
  great: { bg: '#5C8BB0', fg: '#FFFFFF', glyph: '!', label: 'Great move' },
  best: { bg: '#96BC4B', fg: '#111608', glyph: '★', label: 'Best move' },
  book: { bg: '#A88865', fg: '#161512', glyph: 'B', isBook: true, label: 'Book move' },
  inaccuracy: { bg: '#F7C631', fg: '#161512', glyph: '?!', label: 'Inaccuracy' },
  mistake: { bg: '#E68A2E', fg: '#161512', glyph: '?', label: 'Mistake' },
  blunder: { bg: '#CA3431', fg: '#FFFFFF', glyph: '??', label: 'Blunder' },
};

const FILES = 'abcdefgh';

export function MoveBadgeOverlay({
  square,
  classification,
  orientation,
}: MoveBadgeOverlayProps) {
  if (!square || !classification) return null;

  const visual = BADGE_VISUALS[classification];
  if (!visual) return null;

  const fileChar = square[0] ?? 'a';
  const rankNum = Number(square[1] ?? '1');
  const fileIdx = FILES.indexOf(fileChar);
  const rankIdx = rankNum - 1;
  if (fileIdx < 0 || rankIdx < 0 || rankIdx > 7) return null;

  const col = orientation === 'white' ? fileIdx : 7 - fileIdx;
  const row = orientation === 'white' ? 7 - rankIdx : rankIdx;

  // Pin near top-right corner of destination square without clipping at board edges
  const leftPct = (col + 0.86) * 12.5;
  const topPct = (row + 0.14) * 12.5;

  return (
    <div
      key={`${square}-${classification}`}
      data-testid="board-move-badge"
      data-classification={classification}
      data-square={square}
      aria-label={`${visual.label} on ${square}`}
      className="badge-pop pointer-events-none absolute z-30 flex h-5 w-5 items-center justify-center rounded-full border border-[#161512]/80 shadow-md sm:h-6 sm:w-6"
      style={{
        left: `${leftPct}%`,
        top: `${topPct}%`,
        backgroundColor: visual.bg,
        color: visual.fg,
        transform: 'translate(-50%, -50%)',
      }}
    >
      {visual.isBook ? (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2.4}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="h-3 w-3 sm:h-3.5 sm:w-3.5"
        >
          <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
        </svg>
      ) : (
        <span className="font-mono-tabular text-[10px] leading-none font-black tracking-tighter sm:text-[11px]">
          {visual.glyph}
        </span>
      )}
    </div>
  );
}
