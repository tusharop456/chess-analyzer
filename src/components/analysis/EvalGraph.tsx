import { useMemo } from 'react';
import type { GameReviewSummary } from '../../core/analysis/classifier';
import type { MoveNode } from '../../core/chess/moveTree';

interface EvalGraphProps {
  mainlineNodes: MoveNode[];
  summary: GameReviewSummary;
  activePly: number;
  onSelectPly: (ply: number) => void;
}

const SVG_WIDTH = 600;
const SVG_HEIGHT = 112;
const PAD_Y = 8;

export function EvalGraph({
  mainlineNodes,
  summary,
  activePly,
  onSelectPly,
}: EvalGraphProps) {
  const maxPly = mainlineNodes[mainlineNodes.length - 1]?.ply ?? 0;

  const { areaPath, linePath, markers, cursorX } = useMemo(() => {
    if (maxPly <= 0) {
      return { areaPath: '', linePath: '', markers: [], cursorX: 0 };
    }

    const toX = (ply: number) => (ply / maxPly) * SVG_WIDTH;
    const toY = (winPct: number) => {
      const clamped = Math.max(0, Math.min(100, winPct));
      return PAD_Y + ((100 - clamped) / 100) * (SVG_HEIGHT - PAD_Y * 2);
    };

    const points: Array<{ ply: number; x: number; y: number }> = [];
    for (const node of mainlineNodes) {
      const winPct = summary.winPercentByPly[node.ply];
      if (winPct === undefined) continue;
      points.push({
        ply: node.ply,
        x: toX(node.ply),
        y: toY(winPct),
      });
    }

    if (points.length === 0) {
      return { areaPath: '', linePath: '', markers: [], cursorX: 0 };
    }

    const line = points.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const last = points[points.length - 1]!;
    const first = points[0]!;
    const bottomY = SVG_HEIGHT - PAD_Y;
    const area = `${line} L${last.x.toFixed(1)},${bottomY} L${first.x.toFixed(1)},${bottomY} Z`;

    const dotMarkers: Array<{ ply: number; x: number; y: number; color: string; title: string }> = [];
    for (const p of points) {
      const classified = summary.movesByPly[p.ply];
      if (!classified) continue;
      if (classified.classification === 'blunder') {
        dotMarkers.push({
          ply: p.ply,
          x: p.x,
          y: p.y,
          color: '#f87171',
          title: `Ply ${p.ply} (${classified.san}) — Blunder`,
        });
      } else if (classified.classification === 'mistake') {
        dotMarkers.push({
          ply: p.ply,
          x: p.x,
          y: p.y,
          color: '#f59e0b',
          title: `Ply ${p.ply} (${classified.san}) — Mistake`,
        });
      }
    }

    return {
      areaPath: area,
      linePath: line,
      markers: dotMarkers,
      cursorX: toX(Math.min(maxPly, Math.max(0, activePly))),
    };
  }, [mainlineNodes, summary, maxPly, activePly]);

  if (maxPly <= 0 || !linePath) {
    return null;
  }

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const relX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    const targetPly = Math.round(relX * maxPly);
    onSelectPly(targetPly);
  };

  const midY = SVG_HEIGHT / 2;

  return (
    <section
      className="tempered-glass panel-enter mt-3 w-full max-w-[min(78vh,600px)] rounded-xl p-3"
      aria-label="Evaluation graph"
    >
      <div className="mb-1.5 flex items-center justify-between text-[11px]">
        <span className="font-mono-tabular font-semibold tracking-wider text-[#a1a6b0] uppercase">
          [// WIN% ADVANTAGE]
        </span>
        <span className="font-mono-tabular text-[#7c818c]">Click graph to jump</span>
      </div>

      <svg
        data-testid="eval-graph-svg"
        viewBox={`0 0 ${SVG_WIDTH} ${SVG_HEIGHT}`}
        preserveAspectRatio="none"
        onClick={handleSvgClick}
        role="img"
        aria-label="Game evaluation win percentage graph"
        className="h-24 w-full cursor-pointer overflow-hidden rounded-md border border-white/10 bg-[#161512]"
      >
        {/* 50% equilibrium midline */}
        <line
          x1={0}
          y1={midY}
          x2={SVG_WIDTH}
          y2={midY}
          stroke="rgba(255,255,255,0.16)"
          strokeDasharray="4 4"
          strokeWidth={1}
        />

        {/* White Win% area */}
        <path d={areaPath} fill="rgba(238, 236, 232, 0.22)" />

        {/* Evaluation curve */}
        <path d={linePath} fill="none" stroke="#eeece8" strokeWidth={2} />

        {/* Active ply vertical cursor */}
        <line
          data-testid="eval-graph-cursor"
          x1={cursorX}
          y1={0}
          x2={cursorX}
          y2={SVG_HEIGHT}
          stroke="#d4f854"
          strokeWidth={2}
        />

        {/* Mistake / Blunder markers */}
        {markers.map((m) => (
          <circle
            key={m.ply}
            cx={m.x}
            cy={m.y}
            r={4}
            fill={m.color}
            stroke="#161512"
            strokeWidth={1.5}
          >
            <title>{m.title}</title>
          </circle>
        ))}
      </svg>
    </section>
  );
}
