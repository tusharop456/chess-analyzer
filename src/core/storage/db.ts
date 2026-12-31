import { evaluationKey, type SearchHistory } from '../engine/searchHistory';
import Dexie, { type Table } from 'dexie';

export interface EvalCacheEntry {
  normalizedFen: string;
  scoreCp: number | null;
  scoreMate: number | null;
  bestMoveUci: string | null;
  bestPvUci?: string[];
  depth: number;
  nodes: number;
  updatedAt: number;
}

export type NewEvalCacheEntry = Omit<EvalCacheEntry, 'normalizedFen' | 'updatedAt'> & {
  updatedAt?: number;
};

export type SavedGameSource = 'pgn' | 'chesscom' | 'lichess';

export interface SavedGameRecord {
  id: string;
  white: string;
  black: string;
  result: string;
  opening: string | null;
  whiteAccuracy: number | null;
  blackAccuracy: number | null;
  userSide?: 'white' | 'black' | null;
  pgn: string;
  source: SavedGameSource;
  createdAt: number;
  updatedAt: number;
}

export type NewSavedGameInput = Omit<SavedGameRecord, 'id' | 'createdAt' | 'updatedAt'> & {
  id?: string;
};

/**
 * Opening-book identity only. Evaluation rows use evaluationKey and retain draw history.
 * Keeps: <pieces> <turn> <castling> <epSquare>
 */
export function normalizeFenForCache(fen: string): string {
  const parts = fen.trim().split(/\s+/);
  return parts.slice(0, 4).join(' ');
}

/**
 * Computes a deterministic local ID for a game based on its PGN and source.
 */
export function computeGameId(pgn: string, source: SavedGameSource): string {
  const input = `${source}:${pgn.trim()}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `g_${(hash >>> 0).toString(16)}`;
}

export class ChessAnalyzerDB extends Dexie {
  public evalCache!: Table<EvalCacheEntry, string>;
  public games!: Table<SavedGameRecord, string>;

  constructor(dbName = 'ChessAnalyzerDB') {
    super(dbName);
    this.version(1).stores({
      evalCache: '&normalizedFen, updatedAt, nodes',
    });
    this.version(2).stores({
      evalCache: '&normalizedFen, updatedAt, nodes',
      games: '&id, updatedAt, createdAt, source',
    });
    this.version(3).stores({
      evalCache: '&normalizedFen, updatedAt, nodes',
      games: '&id, updatedAt, createdAt, source',
    });
  }
}

let dbInstance: ChessAnalyzerDB | null = null;

function getDb(): ChessAnalyzerDB | null {
  if (typeof indexedDB === 'undefined') {
    return null;
  }
  if (!dbInstance) {
    dbInstance = new ChessAnalyzerDB();
  }
  return dbInstance;
}

export async function getCachedEval(
  fen: string,
  minNodes = 0,
  history?: SearchHistory
): Promise<EvalCacheEntry | null> {
  const db = getDb();
  if (!db) return null;

  try {
    const key = evaluationKey(fen, history);
    const entry = await db.evalCache.get(key);
    if (!entry) return null;
    if (entry.nodes < minNodes) return null;
    return entry;
  } catch {
    return null;
  }
}

export async function putCachedEval(
  fen: string,
  entry: NewEvalCacheEntry,
  history?: SearchHistory
): Promise<void> {
  const db = getDb();
  if (!db) return;

  try {
    const normalizedFen = evaluationKey(fen, history);
    const existing = await db.evalCache.get(normalizedFen);
    if (existing && existing.nodes > entry.nodes) {
      return;
    }

    await db.evalCache.put({
      normalizedFen,
      scoreCp: entry.scoreCp,
      scoreMate: entry.scoreMate,
      bestMoveUci: entry.bestMoveUci,
      bestPvUci: entry.bestPvUci ? entry.bestPvUci.slice(0, 6) : undefined,
      depth: entry.depth,
      nodes: entry.nodes,
      updatedAt: entry.updatedAt ?? Date.now(),
    });
  } catch {
    // Ignore IndexedDB quota or private-mode errors
  }
}

export async function saveGame(input: NewSavedGameInput): Promise<SavedGameRecord | null> {
  const db = getDb();
  if (!db) return null;

  try {
    const now = Date.now();
    const id = input.id ?? computeGameId(input.pgn, input.source);
    const existing = await db.games.get(id);

    const record: SavedGameRecord = {
      id,
      white: input.white,
      black: input.black,
      result: input.result,
      opening: input.opening ?? existing?.opening ?? null,
      whiteAccuracy: input.whiteAccuracy ?? existing?.whiteAccuracy ?? null,
      blackAccuracy: input.blackAccuracy ?? existing?.blackAccuracy ?? null,
      userSide: input.userSide ?? existing?.userSide ?? null,
      pgn: input.pgn,
      source: input.source,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    await db.games.put(record);
    return record;
  } catch {
    return null;
  }
}

export async function listSavedGames(): Promise<SavedGameRecord[]> {
  const db = getDb();
  if (!db) return [];

  try {
    return await db.games.orderBy('updatedAt').reverse().toArray();
  } catch {
    return [];
  }
}

export async function deleteSavedGame(id: string): Promise<void> {
  const db = getDb();
  if (!db) return;

  try {
    await db.games.delete(id);
  } catch {
    // Ignore IndexedDB delete error
  }
}

export async function updateGameReviewSummary(
  id: string,
  summary: { opening: string | null; whiteAccuracy: number; blackAccuracy: number }
): Promise<void> {
  const db = getDb();
  if (!db) return;

  try {
    await db.games.update(id, {
      opening: summary.opening,
      whiteAccuracy: summary.whiteAccuracy,
      blackAccuracy: summary.blackAccuracy,
      updatedAt: Date.now(),
    });
  } catch {
    // Ignore IndexedDB update error
  }
}
