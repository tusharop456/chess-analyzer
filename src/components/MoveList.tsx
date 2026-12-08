import { useEffect, useMemo, useRef, type RefObject } from 'react';
import type { ClassifiedMove, MoveClassification } from '../core/analysis/classifier';
import type { MoveNode } from '../core/chess/moveTree';

interface MoveListProps {
  root: MoveNode;
  treeVersion: number;
  currentId: string;
  currentPly: number;
  branchTotalPlies: number;
  result: string;
  classifiedByNodeId?: Record<string, ClassifiedMove>;
  onSelectNode: (id: string) => void;
  onPrev: () => void;
  onNext: () => void;
  onStart: () => void;
  onEnd: () => void;
  onPromoteVariation: (id: string) => void;
  onDeleteVariation: (id: string) => void;
  onFlipBoard: () => void;
}

const BADGE_CONFIG: Partial<
  Record<MoveClassification, { symbol: string; className: string; label: string }>
> = {
  best: { symbol: '★', className: 'text-lime-400', label: 'Best move' },
  great: { symbol: '!', className: 'text-emerald-400', label: 'Great move' },
  brilliant: { symbol: '!!', className: 'text-teal-300', label: 'Brilliant move' },
  inaccuracy: { symbol: '?!', className: 'text-sky-400', label: 'Inaccuracy' },
  mistake: { symbol: '?', className: 'text-amber-400', label: 'Mistake' },
  blunder: { symbol: '??', className: 'text-red-400', label: 'Blunder' },
};

function MoveBadge({
  classified,
  isActive,
}: {
  classified?: ClassifiedMove;
  isActive: boolean;
}) {
  if (!classified) return null;
  const cfg = BADGE_CONFIG[classified.classification];
  if (!cfg) return null;

  return (
    <span
      data-testid={`move-badge-${classified.ply}`}
      title={`${cfg.label} (Win% loss: ${classified.deltaW.toFixed(1)}%)`}
      className={`ml-1 text-[10px] font-bold ${isActive ? 'text-[#161512]' : cfg.className}`}
    >
      {cfg.symbol}
    </span>
  );
}

interface MainlineRow {
  moveNumber: number;
  white?: MoveNode;
  whiteSidelines: MoveNode[];
  black?: MoveNode;
  blackSidelines: MoveNode[];
}

interface VariationBranchProps {
  startNode: MoveNode;
  currentId: string;
  activeRef: RefObject<HTMLButtonElement | null>;
  depth: number;
  onSelectNode: (id: string) => void;
  onPromoteVariation: (id: string) => void;
  onDeleteVariation: (id: string) => void;
}

function VariationBranch({
  startNode,
  currentId,
  activeRef,
  depth,
  onSelectNode,
  onPromoteVariation,
  onDeleteVariation,
}: VariationBranchProps) {
  const sequence: { node: MoveNode; siblings: MoveNode[]; forceNumber: boolean }[] = [];
  let cursor: MoveNode | undefined = startNode;
  let needNumber = true;

  while (cursor) {
    const siblings = cursor.children.slice(1);
    sequence.push({ node: cursor, siblings, forceNumber: needNumber });
    needNumber = siblings.length > 0;
    cursor = cursor.children[0];
  }

  return (
    <div
      className={`my-0.5 flex flex-wrap items-center gap-x-1 gap-y-0.5 rounded border-l border-white/15 pl-2 text-[11px] ${depth > 1 ? 'ml-2 bg-white/[0.02] py-0.5' : 'ml-1 bg-white/[0.03] py-1 pr-1.5'
        }`}
    >
      <span className="font-mono-tabular text-[#7c818c] select-none">(</span>
      {sequence.map(({ node, siblings, forceNumber }, idx) => {
        const isActive = currentId === node.id;
        const prefix =
          node.moverColor === 'white'
            ? `${node.moveNumber}. `
            : forceNumber || idx === 0
              ? `${node.moveNumber}... `
              : '';

        return (
          <span key={node.id} className="inline-flex flex-wrap items-center gap-0.5">
            {idx === 0 && (
              <span className="mr-0.5 inline-flex items-center gap-0.5">
                <button
                  type="button"
                  onClick={() => onPromoteVariation(node.id)}
                  title="Promote variation to mainline"
                  aria-label={`Promote ${node.san} variation`}
                  className="rounded px-1 text-[10px] text-[#7c818c] hover:bg-white/10 hover:text-[#d4f854]"
                >
                  ↑
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteVariation(node.id)}
                  title="Delete variation"
                  aria-label={`Delete ${node.san} variation`}
                  className="rounded px-1 text-[10px] text-[#7c818c] hover:bg-white/10 hover:text-red-300"
                >
                  ×
                </button>
              </span>
            )}
            <button
              ref={isActive ? activeRef : undefined}
              type="button"
              onClick={() => onSelectNode(node.id)}
              className={`font-mono-tabular rounded px-1.5 py-0.5 transition-colors ${isActive
                ? 'bg-[#d4f854] font-bold text-[#161512]'
                : 'text-[#b5bac4] hover:bg-white/10 hover:text-[#f5f7fa]'
                }`}
            >
              {prefix}
              {node.san}
            </button>
            {siblings.map((alt) => (
              <VariationBranch
                key={alt.id}
                startNode={alt}
                currentId={currentId}
                activeRef={activeRef}
                depth={depth + 1}
                onSelectNode={onSelectNode}
                onPromoteVariation={onPromoteVariation}
                onDeleteVariation={onDeleteVariation}
              />
            ))}
          </span>
        );
      })}
      <span className="font-mono-tabular text-[#7c818c] select-none">)</span>
    </div>
  );
}

export function MoveList({
  root,
  treeVersion,
  currentId,
  currentPly,
  branchTotalPlies,
  result,
  classifiedByNodeId,
  onSelectNode,
  onPrev,
  onNext,
  onStart,
  onEnd,
  onPromoteVariation,
  onDeleteVariation,
  onFlipBoard,
}: MoveListProps) {
  const activeRef = useRef<HTMLButtonElement | null>(null);

  const rows = useMemo<MainlineRow[]>(() => {
    const collected: MainlineRow[] = [];
    let parent: MoveNode = root;
    let cursor = root.children[0];

    while (cursor) {
      const sidelines = parent.children.slice(1);
      if (cursor.moverColor === 'white') {
        collected.push({
          moveNumber: cursor.moveNumber,
          white: cursor,
          whiteSidelines: sidelines,
          blackSidelines: [],
        });
      } else {
        const lastRow = collected[collected.length - 1];
        if (lastRow && lastRow.moveNumber === cursor.moveNumber && !lastRow.black) {
          lastRow.black = cursor;
          lastRow.blackSidelines = sidelines;
        } else {
          collected.push({
            moveNumber: cursor.moveNumber,
            whiteSidelines: [],
            black: cursor,
            blackSidelines: sidelines,
          });
        }
      }
      parent = cursor;
      cursor = cursor.children[0];
    }

    return collected;
  }, [root, treeVersion]);

  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [currentId]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'TEXTAREA' ||
          target.tagName === 'INPUT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        onPrev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        onNext();
      } else if (e.key === 'Home') {
        e.preventDefault();
        onStart();
      } else if (e.key === 'End') {
        e.preventDefault();
        onEnd();
      } else if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        onFlipBoard();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onPrev, onNext, onStart, onEnd, onFlipBoard]);

  const atStart = currentId === root.id;
  const hasNext = currentPly < branchTotalPlies;

  return (
    <section
      className="tempered-glass panel-enter flex flex-col overflow-hidden rounded-xl"
      aria-label="Move list and navigation"
    >
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
        <span className="font-mono-tabular text-[11px] font-semibold tracking-wider text-[#a1a6b0] uppercase">
          [// MOVES · PLY {currentPly}/{branchTotalPlies}]
        </span>
        <button
          type="button"
          onClick={onStart}
          className={`font-mono-tabular rounded px-2 py-0.5 text-[11px] transition-colors ${atStart
            ? 'bg-[#d4f854] font-semibold text-[#161512]'
            : 'text-[#a1a6b0] hover:bg-white/10 hover:text-[#f5f7fa]'
            }`}
        >
          Start
        </button>
      </div>

      <div className="util-scroll h-60 overflow-y-auto px-2 py-2 sm:h-68">
        {rows.length === 0 ? (
          <div className="flex h-full items-center justify-center px-4 text-center text-xs text-[#a1a6b0]">
            Make a move on the board or paste a PGN below to inspect lines.
          </div>
        ) : (
          <div className="space-y-0.5">
            {rows.map((row) => (
              <div key={`${row.moveNumber}-${row.white?.id ?? row.black?.id}`}>
                <div className="grid grid-cols-[44px_1fr_1fr] items-center gap-1 rounded px-1 py-0.5 text-sm">
                  <span className="font-mono-tabular text-xs text-[#7c818c] select-none">
                    {row.moveNumber}.
                  </span>

                  {row.white ? (
                    <button
                      ref={currentId === row.white.id ? activeRef : undefined}
                      type="button"
                      onClick={() => onSelectNode(row.white!.id)}
                      className={`font-mono-tabular flex items-center justify-between rounded px-2 py-1 text-left text-xs font-medium transition-colors sm:text-sm ${
                        currentId === row.white.id
                          ? 'bg-[#d4f854] font-bold text-[#161512]'
                          : 'text-[#f5f7fa] hover:bg-white/10'
                      }`}
                    >
                      <span>{row.white.san}</span>
                      <MoveBadge
                        classified={classifiedByNodeId?.[row.white.id]}
                        isActive={currentId === row.white.id}
                      />
                    </button>
                  ) : (
                    <span className="font-mono-tabular px-2 py-1 text-xs text-[#606570]">...</span>
                  )}

                  {row.black ? (
                    <button
                      ref={currentId === row.black.id ? activeRef : undefined}
                      type="button"
                      onClick={() => onSelectNode(row.black!.id)}
                      className={`font-mono-tabular flex items-center justify-between rounded px-2 py-1 text-left text-xs font-medium transition-colors sm:text-sm ${
                        currentId === row.black.id
                          ? 'bg-[#d4f854] font-bold text-[#161512]'
                          : 'text-[#f5f7fa] hover:bg-white/10'
                      }`}
                    >
                      <span>{row.black.san}</span>
                      <MoveBadge
                        classified={classifiedByNodeId?.[row.black.id]}
                        isActive={currentId === row.black.id}
                      />
                    </button>
                  ) : (
                    <span />
                  )}
                </div>

                {row.whiteSidelines.map((alt) => (
                  <VariationBranch
                    key={alt.id}
                    startNode={alt}
                    currentId={currentId}
                    activeRef={activeRef}
                    depth={1}
                    onSelectNode={onSelectNode}
                    onPromoteVariation={onPromoteVariation}
                    onDeleteVariation={onDeleteVariation}
                  />
                ))}

                {row.blackSidelines.map((alt) => (
                  <VariationBranch
                    key={alt.id}
                    startNode={alt}
                    currentId={currentId}
                    activeRef={activeRef}
                    depth={1}
                    onSelectNode={onSelectNode}
                    onPromoteVariation={onPromoteVariation}
                    onDeleteVariation={onDeleteVariation}
                  />
                ))}
              </div>
            ))}
            {result && result !== '*' && (
              <div className="font-mono-tabular pt-2 text-center text-xs font-semibold text-[#a1a6b0]">
                {result}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Navigation toolbar */}
      <div className="grid grid-cols-4 gap-1.5 border-t border-white/10 bg-[#1c1a17]/75 p-2">
        <button
          type="button"
          onClick={onStart}
          disabled={atStart}
          aria-label="First move"
          title="First move (Home)"
          className="font-mono-tabular rounded-md border border-white/10 bg-[#262421] py-2 text-xs font-semibold text-[#f5f7fa] transition-colors hover:border-white/25 hover:bg-[#312e2a] disabled:cursor-not-allowed disabled:opacity-35"
        >
          |&lt;
        </button>
        <button
          type="button"
          onClick={onPrev}
          disabled={atStart}
          aria-label="Previous move"
          title="Previous move (Left Arrow)"
          className="font-mono-tabular rounded-md border border-white/10 bg-[#262421] py-2 text-xs font-semibold text-[#f5f7fa] transition-colors hover:border-white/25 hover:bg-[#312e2a] disabled:cursor-not-allowed disabled:opacity-35"
        >
          &lt;
        </button>
        <button
          type="button"
          onClick={onNext}
          disabled={!hasNext}
          aria-label="Next move"
          title="Next move (Right Arrow)"
          className="font-mono-tabular rounded-md border border-white/10 bg-[#262421] py-2 text-xs font-semibold text-[#f5f7fa] transition-colors hover:border-white/25 hover:bg-[#312e2a] disabled:cursor-not-allowed disabled:opacity-35"
        >
          &gt;
        </button>
        <button
          type="button"
          onClick={onEnd}
          disabled={!hasNext}
          aria-label="Last move"
          title="Last move (End)"
          className="font-mono-tabular rounded-md border border-white/10 bg-[#262421] py-2 text-xs font-semibold text-[#f5f7fa] transition-colors hover:border-white/25 hover:bg-[#312e2a] disabled:cursor-not-allowed disabled:opacity-35"
        >
          &gt;|
        </button>
      </div>
    </section>
  );
}
