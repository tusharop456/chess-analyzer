interface PlayerBarProps {
  name: string;
  color: 'white' | 'black';
  isUser: boolean;
  accuracy: number | null;
  isTurn: boolean;
  position: 'top' | 'bottom';
}

export function PlayerBar({
  name,
  color,
  isUser,
  accuracy,
  isTurn,
  position,
}: PlayerBarProps) {
  return (
    <div
      data-testid={`player-bar-${position}`}
      data-color={color}
      className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#201e1b] px-2.5 py-1.5"
    >
      <div className="flex min-w-0 items-center gap-2">
        <span
          className={`inline-block h-3 w-3 shrink-0 rounded-sm border ${
            color === 'white'
              ? 'border-white/35 bg-[#eeece8]'
              : 'border-white/25 bg-[#161512]'
          }`}
          aria-hidden="true"
        />
        <span
          className="truncate text-xs font-semibold text-[#f5f7fa]"
          title={name}
        >
          {name}
        </span>
        {isUser && (
          <span
            data-testid="player-you-badge"
            className="font-mono-tabular shrink-0 rounded bg-[#d4f854] px-1.5 py-0.5 text-[9px] font-black tracking-wider text-[#161512] uppercase"
          >
            YOU
          </span>
        )}
        {isTurn && (
          <span
            className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-[#d4f854]"
            title="Turn to move"
            aria-hidden="true"
          />
        )}
      </div>

      {accuracy !== null && (
        <span className="font-mono-tabular shrink-0 rounded border border-white/10 bg-[#161512] px-2 py-0.5 text-[11px] font-bold text-[#d7dae0]">
          {accuracy.toFixed(1)}%
        </span>
      )}
    </div>
  );
}
