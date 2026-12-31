import { evaluationKey, historyForPath } from './core/engine/searchHistory';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DrawShape } from 'chessground/draw';
import type { Key } from 'chessground/types';
import type { SquareName } from 'chessops/types';
import { EvalGraph } from './components/analysis/EvalGraph';
import { MoveExplanationCard } from './components/analysis/MoveExplanationCard';
import { ReviewPanel } from './components/analysis/ReviewPanel';
import { PlayerBar } from './components/board/PlayerBar';
import { ChessBoard } from './components/ChessBoard';
import { DrillPanel } from './components/drill/DrillPanel';
import { EngineHeader } from './components/EngineHeader';
import { EvalBar } from './components/EvalBar';
import {
  IconArrows,
  IconExit,
  IconFlip,
  IconRefresh,
  IconSkipForward,
  IconSpark,
} from './components/Icons';
import { ImportModal } from './components/import/ImportModal';
import { MoveList } from './components/MoveList';
import { ActiveMoveBanner, NavControls } from './components/NavControls';
import { BatchReviewer, type ReviewProgress } from './core/analysis/batchReviewer';
import type { GameReviewSummary } from './core/analysis/classifier';
import {
  DrillSession,
  type DrillTargetSide,
} from './core/analysis/drillManager';
import {
  buildFollowUpPositions,
  explainMove,
  type FollowUpPosition,
} from './core/analysis/explainer';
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
import {
  StateStore,
  type ProfilePlatform,
  type SavedProfilesState,
  type UiPreferences,
} from './utils/stateStore';

const ARROW_STYLES: ReadonlyArray<{ brush: string; lineWidth: number }> = [
  { brush: 'green', lineWidth: 10 },
  { brush: 'blue', lineWidth: 6 },
  { brush: 'yellow', lineWidth: 4 },
];

type MobileTab = 'moves' | 'review' | 'import';

interface FollowUpPreviewState {
  positions: FollowUpPosition[];
  step: number;
}

export function App() {
  const [prefs, setPrefs] = useState<UiPreferences>(() => StateStore.load());
  const [savedProfiles, setSavedProfiles] = useState<SavedProfilesState>(() =>
    StateStore.getSavedProfiles()
  );
  const [syncSignal, setSyncSignal] = useState<{
    seq: number;
    platform: ProfilePlatform;
  } | null>(null);
  const [mobileTab, setMobileTab] = useState<MobileTab>('moves');

  const [tree, setTree] = useState<MoveTree>(() => {
    const initial = MoveTree.fromPgn(SAMPLE_PGN);
    initial.goNext();
    return initial;
  });
  const [treeVersion, setTreeVersion] = useState(0);
  const [currentPgn, setCurrentPgn] = useState(SAMPLE_PGN);
  const [currentSource, setCurrentSource] = useState<SavedGameSource>('pgn');
  const [userSide, setUserSide] = useState<'white' | 'black' | null>(null);
  const [activeSavedId, setActiveSavedId] = useState<string | null>(null);
  const [savedGames, setSavedGames] = useState<SavedGameRecord[]>([]);

  const [engineStatus, setEngineStatus] = useState<EngineControllerStatus>('loading');
  const [multiThreaded, setMultiThreaded] = useState<boolean>(false);
  const liveSearch = useRef<{ id: number; key: string } | null>(null);
  const [analysisByFen, setAnalysisByFen] = useState<Record<string, EngineAnalysis>>({});

  const [isReviewing, setIsReviewing] = useState(false);
  const [reviewProgress, setReviewProgress] = useState<ReviewProgress | null>(null);
  const [reviewSummary, setReviewSummary] = useState<GameReviewSummary | null>(null);
  const [followUpPreview, setFollowUpPreview] = useState<FollowUpPreviewState | null>(null);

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
      const search = liveSearch.current;
      if (!search || search.id !== analysis.searchId) return;
      setAnalysisByFen((prev) => ({
        ...prev,
        [search.key]: analysis,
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
  const isDrillActive = drillSession !== null;
  const activeFollowUpPos =
    followUpPreview ? followUpPreview.positions[followUpPreview.step] ?? null : null;

  const evalTargetFen = activeFollowUpPos ? activeFollowUpPos.fen : currentNode.fen;
  const searchHistory = useMemo(() => {
    void treeVersion;
    return activeFollowUpPos ? undefined : historyForPath(tree.getPathToCurrent());
  }, [tree, treeVersion, activeFollowUpPos]);
  const searchKey = evaluationKey(evalTargetFen, searchHistory);
  const currentAnalysis = analysisByFen[searchKey] ?? null;

  useEffect(() => {
    const controller = engineRef.current;
    if (!controller || isReviewing || isDrillActive) {
      if (isDrillActive) controller?.stop();
      return;
    }

    if (!activeFollowUpPos && currentNode.isGameOver) {
      controller.stop();
      return;
    }

    const id = controller.analyzePosition(evalTargetFen, { depth: 16, history: searchHistory });
    liveSearch.current = { id, key: searchKey };
  }, [evalTargetFen, searchKey, searchHistory, activeFollowUpPos, currentNode.isGameOver, isReviewing, isDrillActive]);

  const mainlineNodes = useMemo(() => {
    void treeVersion;
    return tree.getMainline();
  }, [tree, treeVersion]);

  const detectedOpening = useMemo(() => {
    return detectOpening(mainlineNodes.map((n) => n.fen));
  }, [mainlineNodes]);

  const currentClassified = reviewSummary?.movesByNodeId[currentNode.id];

  const currentExplanation = useMemo(() => {
    if (!currentClassified || !currentNode.parentId) return null;
    const prevNode = tree.getNode(currentNode.parentId);
    if (!prevNode) return null;

    return explainMove({
      fenBefore: prevNode.fen,
      fenAfter: currentNode.fen,
      playedSan: currentClassified.san,
      playedUci: currentClassified.uci,
      moverColor: currentClassified.moverColor,
      classification: currentClassified.classification,
      evalBefore: currentClassified.evalBefore,
      evalAfter: currentClassified.evalAfter,
      bestMoveUci: currentClassified.bestMoveUci,
      bestPvUci: currentClassified.bestPvUci,
      followUpPvUci: currentClassified.followUpPvUci,
      openingName: detectedOpening ? `${detectedOpening.eco} ${detectedOpening.name}` : null,
    });
  }, [currentClassified, currentNode, tree, detectedOpening]);

  const activeDrillItem = useMemo(() => {
    void drillTick;
    return drillSession?.getCurrentItem() ?? null;
  }, [drillSession, drillTick]);

  const mistakeNodes = useMemo(() => {
    if (!reviewSummary) return [];
    return mainlineNodes.filter((n) => {
      const cls = reviewSummary.movesByPly[n.ply]?.classification;
      return cls === 'mistake' || cls === 'blunder';
    });
  }, [mainlineNodes, reviewSummary]);

  const nextMistakeNode = useMemo(() => {
    if (mistakeNodes.length === 0) return null;
    const after = mistakeNodes.find((n) => n.ply > currentNode.ply);
    if (after) return after;
    const first = mistakeNodes[0]!;
    return first.id !== currentNode.id ? first : null;
  }, [mistakeNodes, currentNode.ply, currentNode.id]);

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
    setFollowUpPreview(null);
    setTreeVersion((v) => v + 1);
  }, []);

  const persistCurrentGame = useCallback(
    async (
      targetTree: MoveTree,
      pgn: string,
      source: SavedGameSource,
      openingLabel: string | null,
      summary: GameReviewSummary | null,
      side: 'white' | 'black' | null
    ) => {
      const record = await saveGame({
        id: computeGameId(pgn, source),
        white: targetTree.headers['White'] ?? 'White',
        black: targetTree.headers['Black'] ?? 'Black',
        result: targetTree.result,
        opening: openingLabel,
        whiteAccuracy: summary ? summary.white.accuracy : null,
        blackAccuracy: summary ? summary.black.accuracy : null,
        userSide: side,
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
    (
      pgnText: string,
      source: SavedGameSource,
      existingSavedId?: string,
      importedUserSide?: 'white' | 'black' | null
    ) => {
      reviewerRef.current?.abort();
      setIsReviewing(false);
      setReviewProgress(null);
      setReviewSummary(null);
      setFollowUpPreview(null);
      setDrillSession(null);

      const parsed = MoveTree.fromPgn(pgnText);
      if (parsed.root.children.length > 0) {
        parsed.goNext();
      }
      setTree(parsed);
      setCurrentPgn(pgnText);
      setCurrentSource(source);
      setActiveSavedId(existingSavedId ?? null);
      setUserSide(importedUserSide ?? null);

      if (importedUserSide) {
        setPrefs((prev) => {
          const next: UiPreferences = { ...prev, orientation: importedUserSide };
          StateStore.save(next);
          return next;
        });
      }

      setMobileTab('moves');
    },
    []
  );

  const handleResetBoard = useCallback(() => {
    reviewerRef.current?.abort();
    setIsReviewing(false);
    setReviewProgress(null);
    setReviewSummary(null);
    setFollowUpPreview(null);
    setDrillSession(null);
    setTree(MoveTree.createInitial());
    setCurrentPgn('');
    setCurrentSource('pgn');
    setUserSide(null);
    setActiveSavedId(null);
  }, []);

  const handleStartReview = useCallback(async () => {
    const engine = engineRef.current;
    const reviewer = reviewerRef.current;
    if (!engine || !reviewer || reviewer.isRunning()) return;

    const nodes = tree.getMainline();
    if (nodes.length <= 1) return;

    setDrillSession(null);
    setFollowUpPreview(null);
    setMobileTab('review');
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
      await persistCurrentGame(tree, currentPgn, currentSource, openingLabel, summary, userSide);
    } catch {
      // Aborted or failed; MultiPV 3 restored in BatchReviewer finally block
    } finally {
      setIsReviewing(false);
    }
  }, [tree, currentPgn, currentSource, userSide, persistCurrentGame]);

  const handleCancelReview = useCallback(() => {
    reviewerRef.current?.abort();
  }, []);

  const handleSaveToVault = useCallback(() => {
    if (!currentPgn.trim()) return;
    const openingLabel = detectedOpening ? `${detectedOpening.eco} ${detectedOpening.name}` : null;
    void persistCurrentGame(
      tree,
      currentPgn,
      currentSource,
      openingLabel,
      reviewSummary,
      userSide
    );
  }, [tree, currentPgn, currentSource, detectedOpening, reviewSummary, userSide, persistCurrentGame]);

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
    setFollowUpPreview(null);
    const session = new DrillSession(mainlineNodes, reviewSummary, 'both');
    setDrillSession(session);
    setDrillTick((t) => t + 1);
    setBoardResetSeq((s) => s + 1);
  }, [mainlineNodes, reviewSummary]);

  const handleExitDrill = useCallback(() => {
    setDrillSession(null);
    setBoardResetSeq((s) => s + 1);
  }, []);

  const handleShowFollowUp = useCallback(() => {
    if (!currentExplanation || currentExplanation.followUpUci.length === 0) return;
    const positions = buildFollowUpPositions(
      currentExplanation.followUpStartFen,
      currentExplanation.followUpUci
    );
    if (positions.length <= 1) return;
    setFollowUpPreview({ positions, step: 1 });
  }, [currentExplanation]);

  const handleStepFollowUp = useCallback((delta: number) => {
    setFollowUpPreview((prev) => {
      if (!prev) return null;
      const nextStep = Math.max(0, Math.min(prev.positions.length - 1, prev.step + delta));
      return { ...prev, step: nextStep };
    });
  }, []);

  const handleBackToGame = useCallback(() => {
    setFollowUpPreview(null);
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

      if (followUpPreview) {
        setFollowUpPreview(null);
      }

      if (tree.playMove(orig, dest)) {
        bumpTree();
      }
    },
    [drillSession, followUpPreview, tree, bumpTree]
  );

  const handlePlayUci = useCallback(
    (uci: string) => {
      if (drillSession || followUpPreview) return;
      if (tree.playUci(uci)) {
        bumpTree();
      }
    },
    [drillSession, followUpPreview, tree, bumpTree]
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

  const handleNextMistake = useCallback(() => {
    if (nextMistakeNode && tree.goToNode(nextMistakeNode.id)) {
      bumpTree();
    }
  }, [nextMistakeNode, tree, bumpTree]);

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

      if (!isDrillActive && !activeFollowUpPos) {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          handlePrev();
          return;
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          handleNext();
          return;
        }
        if (e.key === 'Home') {
          e.preventDefault();
          handleStart();
          return;
        }
        if (e.key === 'End') {
          e.preventDefault();
          handleEnd();
          return;
        }
      }

      if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        toggleOrientation();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isDrillActive,
    activeFollowUpPos,
    handlePrev,
    handleNext,
    handleStart,
    handleEnd,
    toggleOrientation,
  ]);

  const whiteName = tree.headers['White'] ?? 'White';
  const blackName = tree.headers['Black'] ?? 'Black';
  const eventName = tree.headers['Event'];

  const mistakeCount = mistakeNodes.length;
  const hasMoves = mainlineNodes.length > 1;

  const boardFen = activeDrillItem
    ? activeDrillItem.fenBefore
    : activeFollowUpPos
      ? activeFollowUpPos.fen
      : currentNode.fen;
  const boardTurn = activeDrillItem
    ? activeDrillItem.side
    : activeFollowUpPos
      ? activeFollowUpPos.turn
      : currentNode.turn;
  const boardOrientation = activeDrillItem ? activeDrillItem.side : prefs.orientation;
  const boardLastMove = activeDrillItem
    ? undefined
    : activeFollowUpPos
      ? activeFollowUpPos.lastMove
      : currentNode.lastMove;
  const boardCheck = activeDrillItem
    ? activeDrillItem.isCheck
    : activeFollowUpPos
      ? activeFollowUpPos.isCheck
      : currentNode.isCheck;
  const boardDests = activeDrillItem
    ? activeDrillItem.dests
    : activeFollowUpPos
      ? activeFollowUpPos.dests
      : currentNode.dests;

  const showBoardBadge = !isDrillActive && !activeFollowUpPos && currentClassified && currentNode.lastMove;
  const badgeSquare = showBoardBadge ? currentNode.lastMove?.[1] : undefined;
  const badgeClassification = showBoardBadge ? currentClassified?.classification : undefined;

  const topScore = isDrillActive
    ? null
    : currentAnalysis?.lines[0]?.score ??
      reviewSummary?.evalsByPly[currentNode.ply]?.score ??
      null;
  const branchTotalPlies = tree.getActiveBranchTotalPlies();
  const atStart = tree.currentId === tree.root.id;
  const hasNext = currentNode.ply < branchTotalPlies;

  const quickSyncPlatform: ProfilePlatform | null = useMemo(() => {
    if (savedProfiles.lastImportTab === 'lichess' && savedProfiles.lichessUsername) {
      return 'lichess';
    }
    if (savedProfiles.lastImportTab === 'chesscom' && savedProfiles.chessComUsername) {
      return 'chesscom';
    }
    if (savedProfiles.chessComUsername) return 'chesscom';
    if (savedProfiles.lichessUsername) return 'lichess';
    return null;
  }, [savedProfiles]);

  const handleQuickSync = useCallback(() => {
    if (!quickSyncPlatform) return;
    setMobileTab('import');
    setSyncSignal((prev) => ({
      seq: (prev?.seq ?? 0) + 1,
      platform: quickSyncPlatform,
    }));
  }, [quickSyncPlatform]);

  const handleProfilesChange = useCallback((profiles: SavedProfilesState) => {
    setSavedProfiles(profiles);
  }, []);

  const topPlayerColor: 'white' | 'black' = boardOrientation === 'white' ? 'black' : 'white';
  const bottomPlayerColor: 'white' | 'black' = boardOrientation === 'white' ? 'white' : 'black';

  const getPlayerProps = (color: 'white' | 'black') => ({
    name: color === 'white' ? whiteName : blackName,
    color,
    isUser: userSide === color,
    accuracy: reviewSummary
      ? color === 'white'
        ? reviewSummary.white.accuracy
        : reviewSummary.black.accuracy
      : null,
    isTurn: boardTurn === color,
  });

  return (
    <div className="flex min-h-screen flex-col bg-[#161512] text-[#f5f7fa]">
      {/* Compact top bar */}
      <header className="border-b border-white/10 bg-[#1c1a17]/85 px-3 py-2 sm:px-6 sm:py-3">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#d4f854] text-sm font-black text-[#161512]">
              ♞
            </div>
            <div className="min-w-0">
              <h1 className="heading-tight truncate text-sm font-bold tracking-tight text-[#f5f7fa] sm:text-lg">
                Local Chess Analysis
              </h1>
              <p className="font-mono-tabular hidden truncate text-[11px] text-[#a1a6b0] sm:block">
                {whiteName} vs {blackName}
                {eventName ? ` · ${eventName}` : ''}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
            {quickSyncPlatform && !isDrillActive && (
              <button
                type="button"
                data-testid="quick-sync-btn"
                onClick={handleQuickSync}
                title={`Sync latest games from ${quickSyncPlatform === 'chesscom' ? 'Chess.com' : 'Lichess'}`}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-md border border-[#d4f854]/40 bg-[#d4f854]/10 px-2 py-1.5 text-[11px] font-semibold text-[#d4f854] transition-colors hover:bg-[#d4f854]/20 active:scale-[0.98] sm:px-2.5 sm:text-xs"
              >
                <IconRefresh className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Sync Games</span>
                <span className="sm:hidden">Sync</span>
              </button>
            )}
            {!isDrillActive && !isReviewing && hasMoves && (
              <button
                type="button"
                onClick={() => void handleStartReview()}
                title="Run Stockfish Game Review"
                className="inline-flex min-h-[36px] items-center gap-1 rounded-md bg-[#d4f854] px-2.5 py-1.5 text-[11px] font-bold text-[#161512] transition-transform duration-150 hover:brightness-105 active:scale-[0.98] sm:hidden"
              >
                <IconSpark className="h-3.5 w-3.5" />
                <span>Review</span>
              </button>
            )}
            <button
              type="button"
              onClick={toggleArrows}
              aria-pressed={prefs.showArrows}
              disabled={isDrillActive}
              title="Toggle engine arrows on board"
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[11px] font-semibold transition-colors disabled:opacity-40 sm:text-xs ${
                prefs.showArrows
                  ? 'border-[#d4f854]/55 bg-[#d4f854]/15 text-[#d4f854]'
                  : 'border-white/14 bg-[#262421] text-[#a1a6b0] hover:border-white/30 hover:text-[#f5f7fa]'
              }`}
            >
              <IconArrows className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Arrows: {prefs.showArrows ? 'On' : 'Off'}</span>
              <span className="sm:hidden">{prefs.showArrows ? 'Arrows' : 'No Arrows'}</span>
            </button>
            <button
              type="button"
              onClick={toggleOrientation}
              title="Flip Board (F)"
              aria-label="Flip Board"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-md border border-white/14 bg-[#262421] px-2.5 py-1.5 text-[11px] font-semibold text-[#f5f7fa] transition-colors hover:border-white/30 hover:bg-[#312e2a] active:scale-[0.98] sm:text-xs"
            >
              <IconFlip className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Flip Board</span>
              <span className="sm:hidden">Flip</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main responsive workspace */}
      <main className="mx-auto w-full max-w-6xl flex-1 px-2.5 py-2.5 sm:px-6 sm:py-6">
        <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1.15fr)_minmax(360px,0.85fr)] lg:gap-6">
          {/* Left column: Mobile Engine Strip + Top PlayerBar + Board + Bottom PlayerBar + Banner + Thumb Dock + Explanation */}
          <div className="flex flex-col items-center gap-1.5 sm:gap-2">
            {/* Compact Engine Strip (Mobile < 1024px) */}
            <div className="w-full max-w-[min(78vh,600px)] lg:hidden">
              <EngineHeader
                fen={boardFen}
                analysis={isDrillActive ? null : currentAnalysis}
                status={engineStatus}
                multiThreaded={multiThreaded}
                multiPv={isReviewing ? 1 : 3}
                isGameOver={currentNode.isGameOver}
                outcomeText={currentNode.outcomeText}
                drillActive={isDrillActive}
                compact
                onPlayUci={handlePlayUci}
              />
            </div>

            {/* Top Player Nameplate */}
            <div className="w-full max-w-[min(78vh,600px)]">
              <PlayerBar position="top" {...getPlayerProps(topPlayerColor)} />
            </div>

            {/* Eval Bar + Chessground Board + On-Board Classification Badge */}
            <div className="flex w-full max-w-[min(78vh,600px)] items-stretch gap-2 sm:gap-3">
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
                  badgeSquare={badgeSquare}
                  badgeClassification={badgeClassification}
                  onMove={handleBoardMove}
                />
              </div>
            </div>

            {/* Bottom Player Nameplate */}
            <div className="w-full max-w-[min(78vh,600px)]">
              <PlayerBar position="bottom" {...getPlayerProps(bottomPlayerColor)} />
            </div>

            {/* Active Move Banner */}
            {!isDrillActive && (
              <div className="w-full max-w-[min(78vh,600px)]">
                <ActiveMoveBanner
                  currentNode={currentNode}
                  classified={currentClassified}
                  branchTotalPlies={branchTotalPlies}
                />
              </div>
            )}

            {/* Primary Thumb Navigation Dock (Mobile < 1024px) */}
            <div
              data-testid="mobile-thumb-dock"
              className="w-full max-w-[min(78vh,600px)] lg:hidden"
            >
              {drillSession ? (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      drillSession.skip();
                      setDrillTick((t) => t + 1);
                      setBoardResetSeq((s) => s + 1);
                    }}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-white/14 bg-[#262421] px-3 text-xs font-semibold text-[#f5f7fa] active:scale-[0.98]"
                  >
                    <IconSkipForward className="h-3.5 w-3.5" />
                    <span>Skip Mistake</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExitDrill}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-red-400/35 bg-red-500/12 px-3 text-xs font-semibold text-red-200 active:scale-[0.98]"
                  >
                    <IconExit className="h-3.5 w-3.5" />
                    <span>Exit Drill</span>
                  </button>
                </div>
              ) : (
                <NavControls
                  atStart={atStart}
                  hasNext={hasNext}
                  hasNextMistake={nextMistakeNode !== null}
                  onStart={handleStart}
                  onPrev={handlePrev}
                  onNext={handleNext}
                  onEnd={handleEnd}
                  onNextMistake={reviewSummary ? handleNextMistake : undefined}
                  size="thumb"
                />
              )}
            </div>

            {/* Coach Move Explanation Card (Desktop & Mobile when reviewed ply is active) */}
            {!isDrillActive && currentExplanation && currentClassified && (
              <div className="w-full max-w-[min(78vh,600px)]">
                <MoveExplanationCard
                  explanation={currentExplanation}
                  classification={currentClassified.classification}
                  followUpActive={followUpPreview !== null}
                  followUpStep={followUpPreview?.step ?? 0}
                  followUpTotal={
                    followUpPreview ? Math.max(0, followUpPreview.positions.length - 1) : 0
                  }
                  onShowFollowUp={handleShowFollowUp}
                  onStepFollowUp={handleStepFollowUp}
                  onBackToGame={handleBackToGame}
                />
              </div>
            )}

            {/* Desktop FEN strip & Eval Graph */}
            <div className="hidden w-full max-w-[min(78vh,600px)] items-center justify-between gap-2 px-1 lg:flex">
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
              <div className="hidden w-full max-w-[min(78vh,600px)] lg:block">
                <EvalGraph
                  mainlineNodes={mainlineNodes}
                  summary={reviewSummary}
                  activePly={currentNode.ply}
                  onSelectPly={handleSelectMainlinePly}
                />
              </div>
            )}
          </div>

          {/* Right column: Desktop full stack & Mobile 3-tab switcher */}
          <div className="flex flex-col gap-3 lg:gap-4">
            {/* Desktop full Engine Header */}
            <div className="hidden lg:block">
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
            </div>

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
                {/* Mobile 3-Tab Switcher (< 1024px) */}
                <div className="w-full max-w-[min(78vh,600px)] self-center lg:hidden">
                  <div
                    role="tablist"
                    aria-label="Mobile workspace tabs"
                    className="mb-2.5 grid grid-cols-3 gap-1.5 rounded-xl border border-white/10 bg-[#1c1a17] p-1"
                  >
                    {(
                      [
                        { id: 'moves', label: 'Moves' },
                        { id: 'review', label: 'Review' },
                        { id: 'import', label: 'Import' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        data-testid={`mobile-tab-${tab.id}`}
                        aria-selected={mobileTab === tab.id}
                        onClick={() => setMobileTab(tab.id)}
                        className={`font-mono-tabular min-h-[40px] rounded-lg px-2 py-1.5 text-xs font-bold transition-colors ${
                          mobileTab === tab.id
                            ? 'bg-[#d4f854] text-[#161512]'
                            : 'text-[#a1a6b0] hover:text-[#f5f7fa]'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  {mobileTab === 'moves' && (
                    <MoveList
                      root={tree.root}
                      treeVersion={treeVersion}
                      currentId={tree.currentId}
                      currentPly={currentNode.ply}
                      branchTotalPlies={branchTotalPlies}
                      result={tree.result}
                      classifiedByNodeId={reviewSummary?.movesByNodeId}
                      showNavFooter={false}
                      onSelectNode={handleSelectNode}
                      onPrev={handlePrev}
                      onNext={handleNext}
                      onStart={handleStart}
                      onEnd={handleEnd}
                      onPromoteVariation={handlePromoteVariation}
                      onDeleteVariation={handleDeleteVariation}
                    />
                  )}

                  {mobileTab === 'review' && (
                    <div className="space-y-3">
                      <ReviewPanel
                        opening={detectedOpening}
                        isReviewing={isReviewing}
                        progress={reviewProgress}
                        summary={reviewSummary}
                        whiteName={whiteName}
                        blackName={blackName}
                        hasMoves={hasMoves}
                        mistakeCount={mistakeCount}
                        isSaved={activeSavedId !== null}
                        onStartReview={handleStartReview}
                        onCancelReview={handleCancelReview}
                        onStartDrill={handleStartDrill}
                        onSaveToVault={handleSaveToVault}
                      />
                      {reviewSummary && (
                        <EvalGraph
                          mainlineNodes={mainlineNodes}
                          summary={reviewSummary}
                          activePly={currentNode.ply}
                          onSelectPly={handleSelectMainlinePly}
                        />
                      )}
                    </div>
                  )}

                  {mobileTab === 'import' && (
                    <ImportModal
                      error={tree.error}
                      savedGames={savedGames}
                      syncSignal={syncSignal}
                      onProfilesChange={handleProfilesChange}
                      onLoadGame={handleLoadGame}
                      onResetBoard={handleResetBoard}
                      onDeleteSavedGame={handleDeleteSavedGame}
                    />
                  )}
                </div>

                {/* Desktop Right Column Stack (>= 1024px) */}
                <div className="hidden lg:flex lg:flex-col lg:gap-4">
                  <ReviewPanel
                    opening={detectedOpening}
                    isReviewing={isReviewing}
                    progress={reviewProgress}
                    summary={reviewSummary}
                    whiteName={whiteName}
                    blackName={blackName}
                    hasMoves={hasMoves}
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
                    hasNextMistake={nextMistakeNode !== null}
                    showNavFooter
                    onSelectNode={handleSelectNode}
                    onPrev={handlePrev}
                    onNext={handleNext}
                    onStart={handleStart}
                    onEnd={handleEnd}
                    onNextMistake={reviewSummary ? handleNextMistake : undefined}
                    onPromoteVariation={handlePromoteVariation}
                    onDeleteVariation={handleDeleteVariation}
                  />

                  <ImportModal
                    error={tree.error}
                    savedGames={savedGames}
                    syncSignal={syncSignal}
                    onProfilesChange={handleProfilesChange}
                    onLoadGame={handleLoadGame}
                    onResetBoard={handleResetBoard}
                    onDeleteSavedGame={handleDeleteSavedGame}
                  />
                </div>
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
          <span className="font-mono-tabular hidden text-[11px] text-[#606570] sm:inline">
            Keys: ←/→ step · Home/End jump · F flip
          </span>
        </div>
      </footer>
    </div>
  );
}

export default App;
