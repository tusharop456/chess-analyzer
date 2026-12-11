import { useState } from 'react';
import { SAMPLE_PGN } from '../../core/chess/gameManager';
import {
  fetchChessComGames,
  fetchLichessGames,
  type ImportedGameSummary,
} from '../../core/chess/pgnImporter';
import type { SavedGameRecord, SavedGameSource } from '../../core/storage/db';
import { IconCheck, IconRefresh, IconTrash } from '../Icons';

export type ImportTab = 'pgn' | 'chesscom' | 'lichess' | 'vault';

interface ImportModalProps {
  error: string | null;
  savedGames: SavedGameRecord[];
  onLoadGame: (
    pgn: string,
    source: SavedGameSource,
    existingSavedId?: string,
    userSide?: 'white' | 'black' | null
  ) => void;
  onResetBoard: () => void;
  onDeleteSavedGame: (id: string) => void;
}

export function ImportModal({
  error,
  savedGames,
  onLoadGame,
  onResetBoard,
  onDeleteSavedGame,
}: ImportModalProps) {
  const [activeTab, setActiveTab] = useState<ImportTab>('pgn');
  const [pgnText, setPgnText] = useState(SAMPLE_PGN);

  const [chessComUser, setChessComUser] = useState('');
  const [chessComGames, setChessComGames] = useState<ImportedGameSummary[]>([]);
  const [chessComLoading, setChessComLoading] = useState(false);
  const [chessComError, setChessComError] = useState<string | null>(null);

  const [lichessUser, setLichessUser] = useState('');
  const [lichessGames, setLichessGames] = useState<ImportedGameSummary[]>([]);
  const [lichessLoading, setLichessLoading] = useState(false);
  const [lichessError, setLichessError] = useState<string | null>(null);

  const handlePgnSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onLoadGame(pgnText, 'pgn');
  };

  const handleFetchChessCom = async (e: React.FormEvent) => {
    e.preventDefault();
    setChessComLoading(true);
    setChessComError(null);
    try {
      const games = await fetchChessComGames(chessComUser);
      setChessComGames(games);
      if (games.length === 0) {
        setChessComError('No games found in the latest monthly archive.');
      }
    } catch (err) {
      setChessComError(err instanceof Error ? err.message : 'Failed to fetch Chess.com games.');
      setChessComGames([]);
    } finally {
      setChessComLoading(false);
    }
  };

  const handleFetchLichess = async (e: React.FormEvent) => {
    e.preventDefault();
    setLichessLoading(true);
    setLichessError(null);
    try {
      const games = await fetchLichessGames(lichessUser);
      setLichessGames(games);
      if (games.length === 0) {
        setLichessError('No recent games found for this Lichess user.');
      }
    } catch (err) {
      setLichessError(err instanceof Error ? err.message : 'Failed to fetch Lichess games.');
      setLichessGames([]);
    } finally {
      setLichessLoading(false);
    }
  };

  const tabs: Array<{ id: ImportTab; label: string }> = [
    { id: 'pgn', label: 'Paste PGN' },
    { id: 'chesscom', label: 'Chess.com' },
    { id: 'lichess', label: 'Lichess' },
    { id: 'vault', label: `Saved Vault (${savedGames.length})` },
  ];

  const renderRemoteGames = (
    games: ImportedGameSummary[],
    source: 'chesscom' | 'lichess'
  ) => {
    if (games.length === 0) return null;
    return (
      <div className="util-scroll mt-2.5 max-h-52 space-y-1.5 overflow-y-auto pr-1">
        {games.map((g) => (
          <button
            key={g.id}
            type="button"
            onClick={() => {
              setPgnText(g.pgn);
              onLoadGame(g.pgn, source, undefined, g.userSide ?? null);
            }}
            className="flex min-h-[44px] w-full items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#161512]/80 px-3 py-2 text-left transition-colors hover:border-[#d4f854]/40 hover:bg-white/[0.06]"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-[#f5f7fa]">
                {g.white} vs {g.black}
              </p>
              <p className="font-mono-tabular mt-0.5 text-[10px] text-[#7c818c]">
                {g.date} · {g.timeControl}
              </p>
            </div>
            <span className="font-mono-tabular shrink-0 rounded bg-white/10 px-1.5 py-0.5 text-[11px] font-semibold text-[#d4f854]">
              {g.result}
            </span>
          </button>
        ))}
      </div>
    );
  };

  return (
    <section
      className="tempered-glass panel-enter rounded-xl p-4"
      aria-label="Game import and saved vault"
    >
      <div
        role="tablist"
        aria-label="Import source tabs"
        className="mb-3 flex flex-wrap gap-1 border-b border-white/10 pb-2"
      >
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`font-mono-tabular min-h-[36px] rounded-md px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
              activeTab === tab.id
                ? 'bg-[#d4f854] text-[#161512]'
                : 'text-[#a1a6b0] hover:bg-white/10 hover:text-[#f5f7fa]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'pgn' && (
        <div>
          <div className="mb-2 flex items-center justify-between gap-2">
            <label
              htmlFor="pgn-textarea"
              className="font-mono-tabular text-[11px] font-semibold tracking-wider text-[#a1a6b0] uppercase"
            >
              [// PASTE PGN]
            </label>
            <button
              type="button"
              onClick={() => setPgnText(SAMPLE_PGN)}
              className="font-mono-tabular text-[11px] text-[#a1a6b0] underline decoration-white/20 underline-offset-2 hover:text-[#f5f7fa]"
            >
              Load Sample Game
            </button>
          </div>

          <form onSubmit={handlePgnSubmit} className="space-y-2.5">
            <textarea
              id="pgn-textarea"
              value={pgnText}
              onChange={(e) => setPgnText(e.target.value)}
              rows={4}
              spellCheck={false}
              placeholder={SAMPLE_PGN}
              className="font-mono-tabular util-scroll w-full resize-y rounded-lg border border-white/12 bg-[#161512] p-2.5 text-xs leading-relaxed text-[#f5f7fa] placeholder-[#606570] focus:border-[#d4f854] focus:outline-none"
            />

            {error && (
              <p role="alert" className="text-xs font-medium text-amber-300">
                {error}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-[#d4f854] px-4 py-2 text-xs font-bold tracking-wide text-[#161512] uppercase transition-transform duration-150 hover:brightness-105 active:scale-[0.98]"
              >
                <IconCheck className="h-3.5 w-3.5" />
                <span>Load PGN</span>
              </button>
              <button
                type="button"
                onClick={onResetBoard}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-white/14 bg-[#262421] px-3 py-2 text-xs font-semibold text-[#d7dae0] transition-colors hover:border-white/30 hover:text-[#f5f7fa] active:scale-[0.98]"
              >
                <IconRefresh className="h-3.5 w-3.5" />
                <span>Starting Position</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {activeTab === 'chesscom' && (
        <div>
          <form onSubmit={handleFetchChessCom} className="flex flex-wrap gap-2">
            <input
              type="text"
              value={chessComUser}
              onChange={(e) => setChessComUser(e.target.value)}
              placeholder="Chess.com username (e.g. Hikaru)"
              aria-label="Chess.com username"
              className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-white/12 bg-[#161512] px-3 py-2 text-xs text-[#f5f7fa] placeholder-[#606570] focus:border-[#d4f854] focus:outline-none"
            />
            <button
              type="submit"
              disabled={chessComLoading}
              className="min-h-[44px] shrink-0 rounded-lg bg-[#d4f854] px-3.5 py-2 text-xs font-bold tracking-wide text-[#161512] uppercase disabled:opacity-50"
            >
              {chessComLoading ? 'Fetching...' : 'Fetch Games'}
            </button>
          </form>
          {chessComError && (
            <p role="alert" className="mt-2 text-xs text-amber-300">
              {chessComError}
            </p>
          )}
          {renderRemoteGames(chessComGames, 'chesscom')}
        </div>
      )}

      {activeTab === 'lichess' && (
        <div>
          <form onSubmit={handleFetchLichess} className="flex flex-wrap gap-2">
            <input
              type="text"
              value={lichessUser}
              onChange={(e) => setLichessUser(e.target.value)}
              placeholder="Lichess username (e.g. DrNykterstein)"
              aria-label="Lichess username"
              className="min-h-[44px] min-w-0 flex-1 rounded-lg border border-white/12 bg-[#161512] px-3 py-2 text-xs text-[#f5f7fa] placeholder-[#606570] focus:border-[#d4f854] focus:outline-none"
            />
            <button
              type="submit"
              disabled={lichessLoading}
              className="min-h-[44px] shrink-0 rounded-lg bg-[#d4f854] px-3.5 py-2 text-xs font-bold tracking-wide text-[#161512] uppercase disabled:opacity-50"
            >
              {lichessLoading ? 'Fetching...' : 'Fetch Games'}
            </button>
          </form>
          {lichessError && (
            <p role="alert" className="mt-2 text-xs text-amber-300">
              {lichessError}
            </p>
          )}
          {renderRemoteGames(lichessGames, 'lichess')}
        </div>
      )}

      {activeTab === 'vault' && (
        <div>
          {savedGames.length === 0 ? (
            <p className="py-4 text-center text-xs text-[#a1a6b0]">
              No saved games yet. Review a game or click Save to store it in IndexedDB.
            </p>
          ) : (
            <div className="util-scroll max-h-56 space-y-1.5 overflow-y-auto pr-1">
              {savedGames.map((sg) => (
                <div
                  key={sg.id}
                  data-testid={`vault-item-${sg.id}`}
                  className="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#161512]/80 px-3 py-2 transition-colors hover:border-white/25"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setPgnText(sg.pgn);
                      onLoadGame(sg.pgn, sg.source, sg.id, sg.userSide ?? null);
                    }}
                    className="min-h-[40px] min-w-0 flex-1 text-left"
                  >
                    <p className="truncate text-xs font-medium text-[#f5f7fa]">
                      {sg.white} vs {sg.black}{' '}
                      <span className="font-mono-tabular text-[#d4f854]">{sg.result}</span>
                    </p>
                    <p className="font-mono-tabular mt-0.5 truncate text-[10px] text-[#7c818c]">
                      {sg.source.toUpperCase()}
                      {sg.opening ? ` · ${sg.opening}` : ''}
                      {sg.whiteAccuracy !== null && sg.blackAccuracy !== null
                        ? ` · ${sg.whiteAccuracy.toFixed(0)}% / ${sg.blackAccuracy.toFixed(0)}%`
                        : ''}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteSavedGame(sg.id)}
                    aria-label={`Delete ${sg.white} vs ${sg.black}`}
                    title="Delete from Vault"
                    className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-md border border-white/12 bg-[#201e1b] px-2 py-1 text-[11px] font-medium text-[#a1a6b0] transition-colors hover:border-red-400/40 hover:bg-red-500/15 hover:text-red-300"
                  >
                    <IconTrash className="h-3.5 w-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
