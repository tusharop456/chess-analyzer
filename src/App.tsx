import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DrawShape } from 'chessground/draw';
import type { Key } from 'chessground/types';
import type { SquareName } from 'chessops/types';
import { EvalGraph } from './components/analysis/EvalGraph';
import { ReviewPanel } from './components/analysis/ReviewPanel';
import { ChessBoard } from './components/ChessBoard';
import { DrillPanel } from './components/drill/DrillPanel';
import { EngineHeader } from './components/EngineHeader';
import { EvalBar } from './components/EvalBar';
import { ImportModal } from './components/import/ImportModal';
import { MoveList } from './components/MoveList';
import { BatchReviewer, type ReviewProgress } from './core/analysis/batchReviewer';
import type { GameReviewSummary } from './core/analysis/classifier';
import {
  DrillSession,
  type DrillTargetSide,
} from './core/analysis/drillManager';
import { detectOpening } from './core/analysis/openingBook';
import { SAMPLE_PGN } from './core/chess/gameManager';
import { MoveTree } from './core/chess/moveTree';
import {
  EngineController,
  type EngineAnalysis,
  type EngineControllerStatus,
} from './core/engine/engineController';
import {
  computeGameId,
  deleteSavedGame,
  listSavedGames,
  saveGame,
  type SavedGameRecord,
  type SavedGameSource,
} from './core/storage/db';
import { StateStore, type UiPreferences } from './utils/stateStore';

const ARROW_STYLES: ReadonlyArray<{ brush: string; lineWidth: number }> = [
  { brush: 'green', lineWidth: 10 },
  { brush: 'blue', lineWidth: 6 },
  { brush: 'yellow', lineWidth: 4 },
];

export function App() {
  const [prefs, setPrefs] = useState<UiPreferences>(() => StateStore.load());

  const [tree, setTree] = useState<MoveTree>(() => {
    const initial = MoveTree.fromPgn(SAMPLE_PGN);
    initial.goNext();
    return initial;
  });
  const [treeVersion, setTreeVersion] = useState(0);
  const [currentPgn, setCurrentPgn] = useState(SAMPLE_PGN);
  const [currentSource, setCurrentSource] = useState<SavedGameSource>('pgn');
  const [activeSavedId, setActiveSavedId] = useState<string | null>(null);
  const [savedGames, setSavedGames] = useState<SavedGameRecord[]>([]);

  const [engineStatus, setEngineStatus] = useState<EngineControllerStatus>('loading');
  const [multiThreaded, setMultiThreaded] = useState<boolean>(false);
  const [analysisByFen, setAnalysisByFen] = useState<Record<string, EngineAnalysis>>({});

  const [isReviewing, setIsReviewing] = useState(false);
  const [reviewProgress, setReviewProgress] = useState<ReviewProgress | null>(null);
  const [reviewSummary, setReviewSummary] = useState<GameReviewSummary | null>(null);

  const [drillSession, setDrillSession] = useState<DrillSession | null>(null);
  const [drillTick, setDrillTick] = useState(0);
  const [boardResetSeq, setBoardResetSeq] = useState(0);

  const engineRef = useRef<EngineController | null>(null);
  const reviewerRef = useRef<BatchReviewer | null>(null);

  const refreshSavedGames = useCallback(async () => {
    const games = await listSavedGames();
    setSavedGames(games);
  }, []);

  useEffect(() => {
    void refreshSavedGames();
  }, [refreshSavedGames]);

  useEffect(() => {
    const controller = new EngineController({ initialMultiPv: 3, debounceMs: 50 });
    engineRef.current = controller;
    reviewerRef.current = new BatchReviewer();

    const unsubStatus = controller.onStatusChange((status, mt) => {
      setEngineStatus(status);
      setMultiThreaded(mt);
    });

    const unsubAnalysis = controller.onAnalysis((analysis) => {
      setAnalysisByFen((prev) => ({
        ...prev,
        [analysis.fen]: analysis,
      }));
    });

    return () => {
      reviewerRef.current?.abort();
      reviewerRef.current = null;
      unsubStatus();
      unsubAnalysis();
      controller.destroy();
      engineRef.current = null;
    };
  }, []);

  const currentNode = tree.currentNode;
  const currentAnalysis = analysisByFen[currentNode.fen] ?? null;
  const isDrillActive = drillSession !== null;

  useEffect(() => {
    const controller = engineRef.current;
    if (!controller || isReviewing || isDrillActive) {
      if (isDrillActive) controller?.stop();
      return;
    }

    if (currentNode.isGameOver) {
      controller.stop();
      return;
    }

    controller.analyzePosition(currentNode.fen, { depth: 16 });
  }, [currentNode.fen, currentNode.isGameOver, isReviewing, isDrillActive]);

  const mainlineNodes = useMemo(() => {
    void treeVersion;
    return tree.getMainline();
  }, [tree, treeVersion]);

  const detectedOpening = useMemo(() => {
    return detectOpening(mainlineNodes.map((n) => n.fen));
  }, [mainlineNodes]);

  const activeDrillItem = useMemo(() => {
    void drillTick;
    return drillSession?.getCurrentItem() ?? null;
  }, [drillSession, drillTick]);

  const autoShapes = useMemo<DrawShape[]>(() => {
    void drillTick;
    if (drillSession) {
      const item = drillSession.getCurrentItem();
      if (!item) return [];
      const status = drillSession.getStatus();
      if (status === 'revealed' && item.bestMoveUci.length >= 4) {
        return [
          {
            orig: item.bestMoveUci.slice(0, 2) as Key,
            dest: item.bestMoveUci.slice(2, 4) as Key,
            brush: 'green',
            modifiers: { lineWidth: 10 },
          },
        ];
      }
      const hintSq = drillSession.getHintSquare();
      if (hintSq) {
        return [{ orig: hintSq as Key, brush: 'yellow' }];
      }
      return [];
    }

    if (!prefs.showArrows || !currentAnalysis || currentNode.isGameOver || isReviewing) {
      return [];
    }

    const shapes: DrawShape[] = [];
    for (let i = 0; i < currentAnalysis.lines.length; i++) {
      const line = currentAnalysis.lines[i];
      const uci = line?.pv[0];
      if (!uci || uci.length < 4) continue;

      const orig = uci.slice(0, 2) as Key;
      const dest = uci.slice(2, 4) as Key;
      const style = ARROW_STYLES[i] ?? ARROW_STYLES[ARROW_STYLES.length - 1]!;

      shapes.push({
        orig,
        dest,
        brush: style.brush,
        modifiers: { lineWidth: style.lineWidth },
      });
    }
    return shapes;
  }, [
    drillSession,
    drillTick,
    prefs.showArrows,
    currentAnalysis,
    currentNode.isGameOver,
    isReviewing,
  ]);

  const bumpTree = useCallback(() => {
    setTreeVersion((v) => v + 1);
  }, []);

  const persistCurrentGame = useCallback(
    async (
      targetTree: MoveTree,
      pgn: string,
      source: SavedGameSource,
      openingLabel: string | null,
      summary: GameReviewSummary | null
    ) => {
      const record = await saveGame({
        id: computeGameId(pgn, source),
        white: targetTree.headers['White'] ?? 'White',
        black: targetTree.headers['Black'] ?? 'Black',
        result: targetTree.result,
        opening: openingLabel,
        whiteAccuracy: summary ? summary.white.accuracy : null,
        blackAccuracy: summary ? summary.black.accuracy : null,
        pgn,
        source,
      });
      if (record) {
        setActiveSavedId(record.id);
        await refreshSavedGames();
      }
    },
    [refreshSavedGames]
  );

  const handleLoadGame = useCallback(
    (pgnText: string, source: SavedGameSource, existingSavedId?: string) => {
      reviewerRef.current?.abort();
      setIsReviewing(false);
      setReviewProgress(null);
      setReviewSummary(null);
      setDrillSession(null);

      const parsed = MoveTree.fromPgn(pgnText);
      if (parsed.root.children.length > 0) {
        parsed.goNext();
      }
      setTree(parsed);
      setCurrentPgn(pgnText);
      setCurrentSource(source);
      setActiveSavedId(existingSavedId ?? null);
    },
    []
  );

  const handleResetBoard = useCallback(() => {
    reviewerRef.current?.abort();
    setIsReviewing(false);
    setReviewProgress(null);
    setReviewSummary(null);
    setDrillSession(null);
    setTree(MoveTree.createInitial());
    setCurrentPgn('');
    setCurrentSource('pgn');
    setActiveSavedId(null);
  }, []);

  const handleStartReview = useCallback(async () => {
    const engine = engineRef.current;
    const reviewer = reviewerRef.current;
    if (!engine || !reviewer || reviewer.isRunning()) return;

    const nodes = tree.getMainline();
    if (nodes.length <= 1) return;

    setDrillSession(null);
    setIsReviewing(true);
    setReviewSummary(null);
    setReviewProgress({ completed: 0, total: nodes.length, cachedHits: 0 });

    try {
      const isNarrowViewport =
        typeof window !== 'undefined' ? window.innerWidth < 768 : false;
      const summary = await reviewer.reviewMainline(nodes, engine, {
        isNarrowViewport,
        onProgress: (p) => setReviewProgress(p),
      });
      setReviewSummary(summary);

      const opening = detectOpening(nodes.map((n) => n.fen));
      const openingLabel = opening ? `${opening.eco} ${opening.name}` : null;
      await persistCurrentGame(tree, currentPgn, currentSource, openingLabel, summary);
    } catch {
      // Aborted or failed; MultiPV 3 restored in BatchReviewer finally block
    } finally {
      setIsReviewing(false);
    }
  }, [tree, currentPgn, currentSource, persistCurrentGame]);

  const handleCancelReview = useCallback(() => {
    reviewerRef.current?.abort();
  }, []);

  const handleSaveToVault = useCallback(() => {
    if (!currentPgn.trim()) return;
    const openingLabel = detectedOpening ? `${detectedOpening.eco} ${detectedOpening.name}` : null;
    void persistCurrentGame(tree, currentPgn, currentSource, openingLabel, reviewSummary);
  }, [tree, currentPgn, currentSource, detectedOpening, reviewSummary, persistCurrentGame]);

  const handleDeleteSavedGame = useCallback(
    async (id: string) => {
      await deleteSavedGame(id);
      if (activeSavedId === id) {
        setActiveSavedId(null);
      }
      await refreshSavedGames();
    },
    [activeSavedId, refreshSavedGames]
  );

  const handleStartDrill = useCallback(() => {
    if (!reviewSummary) return;
    const session = new DrillSession(mainlineNodes, reviewSummary, 'both');
    setDrillSession(session);
    setDrillTick((t) => t + 1);
    setBoardResetSeq((s) => s + 1);
  }, [mainlineNodes, reviewSummary]);

  const handleExitDrill = useCallback(() => {
    setDrillSession(null);
    setBoardResetSeq((s) => s + 1);
  }, []);

  const handleBoardMove = useCallback(
    (orig: SquareName, dest: SquareName) => {
      if (drillSession) {
        void drillSession.evaluateAttemptWithCache(orig, dest).then((outcome) => {
          setDrillTick((t) => t + 1);
          if (!outcome.passed) {
            setBoardResetSeq((s) => s + 1);
          }
        });
        return;
      }

      if (tree.playMove(orig, dest)) {
        bumpTree();
      }
    },
    [drillSession, tree, bumpTree]
  );

  const handlePlayUci = useCallback(
    (uci: string) => {
      if (drillSession) return;
      if (tree.playUci(uci)) {
        bumpTree();
      }
    },
    [drillSession, tree, bumpTree]
  );

  const handleSelectMainlinePly = useCallback(
    (ply: number) => {
      if (drillSession) return;
      const target = mainlineNodes[ply];
      if (target && tree.goToNode(target.id)) {
        bumpTree();
      }
    },
    [drillSession, mainlineNodes, tree, bumpTree]
  );

  const handleSelectNode = useCallback(
    (id: string) => {
      if (tree.goToNode(id)) {
        bumpTree();
      }
    },
    [tree, bumpTree]
  );

  const handlePrev = useCallback(() => {
    if (tree.goPrev()) bumpTree();
  }, [tree, bumpTree]);

  const handleNext = useCallback(() => {
    if (tree.goNext()) bumpTree();
  }, [tree, bumpTree]);

  const handleStart = useCallback(() => {
    if (tree.goStart()) bumpTree();
  }, [tree, bumpTree]);

  const handleEnd = useCallback(() => {
    if (tree.goEnd()) bumpTree();
  }, [tree, bumpTree]);

  const handlePromoteVariation = useCallback(
    (id: string) => {
      if (tree.promoteVariation(id)) bumpTree();
    },
    [tree, bumpTree]
  );

  const handleDeleteVariation = useCallback(
    (id: string) => {
      if (tree.deleteVariation(id)) bumpTree();
    },
    [tree, bumpTree]
  );

  const toggleOrientation = useCallback(() => {
    setPrefs((prev) => {
      const next: UiPreferences = {
        ...prev,
        orientation: prev.orientation === 'white' ? 'black' : 'white',
      };
      StateStore.save(next);
      return next;
    });
  }, []);

  const toggleArrows = useCallback(() => {
    setPrefs((prev) => {
      const next: UiPreferences = {
        ...prev,
        showArrows: !prev.showArrows,
      };
      StateStore.save(next);
      return next;
    });
  }, []);

  const whiteName = tree.headers['White'] ?? 'White';
  const blackName = tree.headers['Black'] ?? 'Black';
  const eventName = tree.headers['Event'];

  const mistakeCount = useMemo(() => {
    if (!reviewSummary) return 0;
    return (
      reviewSummary.white.counts.mistake +
      reviewSummary.white.counts.blunder +
      reviewSummary.black.counts.mistake +
      reviewSummary.black.counts.blunder
    );
  }, [reviewSummary]);

  const boardFen = activeDrillItem ? activeDrillItem.fenBefore : currentNode.fen;
  const boardTurn = activeDrillItem ? activeDrillItem.side : currentNode.turn;
  const boardOrientation = activeDrillItem ? activeDrillItem.side : prefs.orientation;
  const boardLastMove = activeDrillItem ? undefined : currentNode.lastMove;
  const boardCheck = activeDrillItem ? activeDrillItem.isCheck : currentNode.isCheck;
  const boardDests = activeDrillItem ? activeDrillItem.dests : currentNode.dests;

  const topScore = isDrillActive
    ? null
    : currentAnalysis?.lines[0]?.score ??
      reviewSummary?.evalsByPly[currentNode.ply]?.score ??
      null;
  const branchTotalPlies = tree.getActiveBranchTotalPlies();

  return (
    <div className="flex min-h-screen flex-col bg-[#161512] text-[#f5f7fa]">
      {/* Compact top bar */}
      <header className="border-b border-white/10 bg-[#1c1a17]/80 px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="flex h-7 w-7 items-center justify-center rounded-md bg-[#d4f854] text-sm font-black text-[#161512]">
              ♞
            </div>
            <div>
              <h1 className="heading-tight text-base font-bold tracking-tight text-[#f5f7fa] sm:text-lg">
                Local Chess Analysis
              </h1>
              <p className="font-mono-tabular text-[11px] text-[#a1a6b0]">
                {whiteName} vs {blackName}
                {eventName ? ` · ${eventName}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleArrows}
              aria-pressed={prefs.showArrows}
              disabled={isDrillActive}
              className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-40 ${
                prefs.showArrows
                  ? 'border-[#d4f854]/60 bg-[#d4f854]/15 text-[#d4f854]'
                  : 'border-white/12 bg-[#262421] text-[#a1a6b0] hover:border-white/25 hover:text-[#f5f7fa]'
              }`}
            >
              Arrows: {prefs.showArrows ? 'On' : 'Off'}
            </button>
            <button
              type="button"
              onClick={toggleOrientation}
              title="Flip board (F)"
              className="rounded-md border border-white/12 bg-[#262421] px-3 py-1.5 text-xs font-medium text-[#f5f7fa] transition-colors hover:border-white/25 hover:bg-[#312e2a]"
            >
              Flip ({boardOrientation === 'white' ? 'White' : 'Black'})
            </button>
          </div>
        </div>
      </header>

      {/* Main 2-column analysis workspace */}
      <main className="mx-auto w-full max-w-6xl flex-1 px-3 py-5 sm:px-6 sm:py-7">
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1.15fr)_minmax(340px,0.85fr)]">
          {/* Left column: EvalBar + Chessground board + EvalGraph */}
          <div className="flex flex-col items-center">
            <div className="flex w-full max-w-[min(78vh,600px)] items-stretch gap-2.5 sm:gap-3">
              <EvalBar
                score={topScore}
                orientation={boardOrientation}
                isSearching={!isDrillActive && engineStatus === 'searching'}
              />
              <div className="min-w-0 flex-1">
                <ChessBoard
                  fen={boardFen}
                  turn={boardTurn}
                  orientation={boardOrientation}
                  lastMove={boardLastMove}
                  inCheck={boardCheck}
                  dests={boardDests}
                  autoShapes={autoShapes}
                  resetSeq={boardResetSeq}
                  onMove={handleBoardMove}
                />
              </div>
            </div>

            <div className="mt-2.5 flex w-full max-w-[min(78vh,600px)] items-center justify-between gap-2 px-1">
              <span
                className="font-mono-tabular truncate text-[11px] text-[#7c818c]"
                title={boardFen}
              >
                FEN: {boardFen}
              </span>
              <span className="font-mono-tabular shrink-0 text-[11px] text-[#a1a6b0]">
                {boardTurn === 'white' ? 'White to move' : 'Black to move'}
              </span>
            </div>

            {reviewSummary && !isDrillActive && (
              <EvalGraph
                mainlineNodes={mainlineNodes}
                summary={reviewSummary}
                activePly={currentNode.ply}
                onSelectPly={handleSelectMainlinePly}
              />
            )}
          </div>

          {/* Right column: Engine Header + Drill / Review / MoveList / Import */}
          <div className="flex flex-col gap-4">
            <EngineHeader
              fen={boardFen}
              analysis={isDrillActive ? null : currentAnalysis}
              status={engineStatus}
              multiThreaded={multiThreaded}
              multiPv={isReviewing ? 1 : 3}
              isGameOver={currentNode.isGameOver}
              outcomeText={currentNode.outcomeText}
              drillActive={isDrillActive}
              onPlayUci={handlePlayUci}
            />

            {drillSession ? (
              <DrillPanel
                currentItem={activeDrillItem}
                index={drillSession.getIndex()}
                total={drillSession.getTotal()}
                solvedCount={drillSession.getSolvedCount()}
                status={drillSession.getStatus()}
                message={drillSession.getMessage()}
                targetSide={drillSession.getTargetSide()}
                onChangeTargetSide={(side: DrillTargetSide) => {
                  drillSession.setTargetSide(side);
                  setDrillTick((t) => t + 1);
                  setBoardResetSeq((s) => s + 1);
                }}
                onHint={() => {
                  drillSession.useHint();
                  setDrillTick((t) => t + 1);
                }}
                onReveal={() => {
                  drillSession.revealSolution();
                  setDrillTick((t) => t + 1);
                }}
                onSkip={() => {
                  drillSession.skip();
                  setDrillTick((t) => t + 1);
                  setBoardResetSeq((s) => s + 1);
                }}
                onNext={() => {
                  drillSession.next();
                  setDrillTick((t) => t + 1);
                  setBoardResetSeq((s) => s + 1);
                }}
                onRestart={() => {
                  drillSession.setTargetSide(drillSession.getTargetSide());
                  setDrillTick((t) => t + 1);
                  setBoardResetSeq((s) => s + 1);
                }}
                onExit={handleExitDrill}
              />
            ) : (
              <>
                <ReviewPanel
                  opening={detectedOpening}
                  isReviewing={isReviewing}
                  progress={reviewProgress}
                  summary={reviewSummary}
                  whiteName={whiteName}
                  blackName={blackName}
                  hasMoves={mainlineNodes.length > 1}
                  mistakeCount={mistakeCount}
                  isSaved={activeSavedId !== null}
                  onStartReview={handleStartReview}
                  onCancelReview={handleCancelReview}
                  onStartDrill={handleStartDrill}
                  onSaveToVault={handleSaveToVault}
                />

                <MoveList
                  root={tree.root}
                  treeVersion={treeVersion}
                  currentId={tree.currentId}
                  currentPly={currentNode.ply}
                  branchTotalPlies={branchTotalPlies}
                  result={tree.result}
                  classifiedByNodeId={reviewSummary?.movesByNodeId}
                  onSelectNode={handleSelectNode}
                  onPrev={handlePrev}
                  onNext={handleNext}
                  onStart={handleStart}
                  onEnd={handleEnd}
                  onPromoteVariation={handlePromoteVariation}
                  onDeleteVariation={handleDeleteVariation}
                  onFlipBoard={toggleOrientation}
                />

                <ImportModal
                  error={tree.error}
                  savedGames={savedGames}
                  onLoadGame={handleLoadGame}
                  onResetBoard={handleResetBoard}
                  onDeleteSavedGame={handleDeleteSavedGame}
                />
              </>
            )}
          </div>
        </div>
      </main>

      {/* Minimal local-first footer */}
      <footer className="border-t border-white/10 px-4 py-3 text-xs text-[#7c818c] sm:px-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2">
          <span className="font-mono-tabular">
            Offline PWA · chessops + chessground + Stockfish 19 WASM + IndexedDB · GPLv3
          </span>
          <span className="font-mono-tabular text-[11px] text-[#606570]">
            Keys: ←/→ step · Home/End jump · F flip
          </span>
        </div>
      </footer>
    </div>
  );
}

export default App;
