import { useEffect, useRef } from 'react';
import { Chessground } from 'chessground';
import type { Api } from 'chessground/api';
import type { DrawShape } from 'chessground/draw';
import type { Key } from 'chessground/types';
import type { Color, SquareName } from 'chessops/types';
import type { MoveClassification } from '../core/analysis/classifier';
import type { BoardDests } from '../core/chess/gameManager';
import { MoveBadgeOverlay } from './board/MoveBadgeOverlay';

interface ChessBoardProps {
  fen: string;
  turn: Color;
  orientation: 'white' | 'black';
  lastMove: [SquareName, SquareName] | undefined;
  inCheck: boolean;
  dests: BoardDests;
  autoShapes: DrawShape[];
  resetSeq?: number;
  badgeSquare?: SquareName;
  badgeClassification?: MoveClassification;
  onMove: (orig: SquareName, dest: SquareName) => void;
}

export function ChessBoard({
  fen,
  turn,
  orientation,
  lastMove,
  inCheck,
  dests,
  autoShapes,
  resetSeq = 0,
  badgeSquare,
  badgeClassification,
  onMove,
}: ChessBoardProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const apiRef = useRef<Api | null>(null);
  const onMoveRef = useRef(onMove);

  useEffect(() => {
    onMoveRef.current = onMove;
  }, [onMove]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const api = Chessground(el, {
      fen,
      orientation,
      turnColor: turn,
      lastMove: lastMove as [Key, Key] | undefined,
      check: inCheck ? turn : false,
      coordinates: true,
      autoCastle: true,
      highlight: {
        lastMove: true,
        check: true,
      },
      animation: {
        enabled: true,
        duration: 160,
      },
      movable: {
        free: false,
        color: turn,
        dests: dests as Map<Key, Key[]>,
        showDests: true,
        rookCastle: true,
        events: {
          after: (orig, dest) => {
            onMoveRef.current(orig as SquareName, dest as SquareName);
          },
        },
      },
      drawable: {
        enabled: true,
        visible: true,
        defaultSnapToValidMove: true,
        eraseOnClick: false,
        autoShapes,
      },
      draggable: {
        enabled: true,
        showGhost: true,
      },
      selectable: {
        enabled: true,
      },
    });

    apiRef.current = api;

    const observer = new ResizeObserver(() => {
      api.redrawAll();
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      api.destroy();
      apiRef.current = null;
    };
    // Initialize Chessground instance once; updates flow through api.set below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const api = apiRef.current;
    if (!api) return;

    api.set({
      fen,
      orientation,
      turnColor: turn,
      lastMove: lastMove as [Key, Key] | undefined,
      check: inCheck ? turn : false,
      movable: {
        free: false,
        color: turn,
        dests: dests as Map<Key, Key[]>,
        showDests: true,
        rookCastle: true,
      },
      drawable: {
        enabled: true,
        visible: true,
        defaultSnapToValidMove: true,
        eraseOnClick: false,
        autoShapes,
      },
    });
    api.setAutoShapes(autoShapes);
  }, [fen, orientation, turn, lastMove, inCheck, dests, autoShapes, resetSeq]);

  return (
    <div className="relative aspect-square w-full overflow-hidden rounded-lg border border-white/15 bg-[#262421] shadow-[0_24px_48px_-12px_rgba(0,0,0,0.65)]">
      <div ref={containerRef} className="h-full w-full" />
      <MoveBadgeOverlay
        square={badgeSquare}
        classification={badgeClassification}
        orientation={orientation}
      />
    </div>
  );
}
