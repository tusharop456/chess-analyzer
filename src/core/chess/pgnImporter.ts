export type ImportSource = 'chesscom' | 'lichess';

export interface ImportedGameSummary {
  id: string;
  source: ImportSource;
  white: string;
  black: string;
  result: string;
  date: string;
  timeControl: string;
  pgn: string;
  userSide?: 'white' | 'black';
}

function detectUserSide(
  username: string,
  white: string,
  black: string
): 'white' | 'black' | undefined {
  const target = username.trim().toLowerCase();
  if (!target) return undefined;
  if (white.trim().toLowerCase() === target) return 'white';
  if (black.trim().toLowerCase() === target) return 'black';
  return undefined;
}

export type FetchLike = typeof fetch;

interface ChessComArchivesResponse {
  archives?: string[];
}

interface ChessComPlayer {
  username?: string;
  result?: string;
}

interface ChessComGame {
  url?: string;
  uuid?: string;
  pgn?: string;
  time_class?: string;
  time_control?: string;
  end_time?: number;
  white?: ChessComPlayer;
  black?: ChessComPlayer;
}

interface ChessComGamesResponse {
  games?: ChessComGame[];
}

interface LichessPlayer {
  user?: { name?: string };
  aiLevel?: number;
}

interface LichessGame {
  id?: string;
  speed?: string;
  perf?: string;
  status?: string;
  winner?: 'white' | 'black';
  createdAt?: number;
  pgn?: string;
  players?: {
    white?: LichessPlayer;
    black?: LichessPlayer;
  };
}

function formatEpochDate(msOrSec: number | undefined, isSeconds: boolean): string {
  if (!msOrSec || !Number.isFinite(msOrSec)) return 'Unknown';
  const ms = isSeconds ? msOrSec * 1000 : msOrSec;
  return new Date(ms).toISOString().slice(0, 10);
}

function chessComResult(game: ChessComGame): string {
  if (game.white?.result === 'win') return '1-0';
  if (game.black?.result === 'win') return '0-1';
  if (game.pgn) {
    const match = game.pgn.match(/\[Result\s+"([^"]+)"\]/);
    if (match?.[1]) return match[1];
  }
  return '1/2-1/2';
}

function lichessResult(game: LichessGame): string {
  if (game.winner === 'white') return '1-0';
  if (game.winner === 'black') return '0-1';
  if (game.status === 'draw' || game.status === 'stalemate' || game.status === 'insufficient') {
    return '1/2-1/2';
  }
  return '*';
}

function mapHttpError(platform: string, username: string, status: number): Error {
  if (status === 404) {
    return new Error(`${platform} user "${username}" not found.`);
  }
  if (status === 429) {
    return new Error(`${platform} rate limit reached. Please wait a moment and try again.`);
  }
  return new Error(`${platform} returned HTTP ${status}.`);
}

export async function fetchChessComGames(
  username: string,
  fetchImpl: FetchLike = globalThis.fetch
): Promise<ImportedGameSummary[]> {
  const cleanUser = username.trim();
  if (!cleanUser) {
    throw new Error('Enter a Chess.com username.');
  }

  let archivesRes: Response;
  try {
    archivesRes = await fetchImpl(
      `https://api.chess.com/pub/player/${encodeURIComponent(cleanUser.toLowerCase())}/games/archives`
    );
  } catch {
    throw new Error('Network error reaching Chess.com API. Check your internet connection.');
  }

  if (!archivesRes.ok) {
    throw mapHttpError('Chess.com', cleanUser, archivesRes.status);
  }

  const archivesJson = (await archivesRes.json()) as ChessComArchivesResponse;
  const archives = archivesJson.archives ?? [];
  const latestUrl = archives[archives.length - 1];
  if (!latestUrl) {
    return [];
  }

  let gamesRes: Response;
  try {
    gamesRes = await fetchImpl(latestUrl);
  } catch {
    throw new Error('Network error fetching Chess.com monthly archive.');
  }

  if (!gamesRes.ok) {
    throw mapHttpError('Chess.com', cleanUser, gamesRes.status);
  }

  const gamesJson = (await gamesRes.json()) as ChessComGamesResponse;
  const rawGames = (gamesJson.games ?? [])
    .filter((g): g is ChessComGame & { pgn: string } => typeof g.pgn === 'string' && g.pgn.trim().length > 0)
    .sort((a, b) => (b.end_time ?? 0) - (a.end_time ?? 0))
    .slice(0, 20);

  return rawGames.map((g, idx) => {
    const white = g.white?.username ?? 'White';
    const black = g.black?.username ?? 'Black';
    return {
      id: g.uuid ?? g.url ?? `chesscom-${g.end_time ?? idx}-${idx}`,
      source: 'chesscom',
      white,
      black,
      result: chessComResult(g),
      date: formatEpochDate(g.end_time, true),
      timeControl: g.time_class ?? g.time_control ?? 'standard',
      pgn: g.pgn,
      userSide: detectUserSide(cleanUser, white, black),
    };
  });
}

export async function fetchLichessGames(
  username: string,
  fetchImpl: FetchLike = globalThis.fetch
): Promise<ImportedGameSummary[]> {
  const cleanUser = username.trim();
  if (!cleanUser) {
    throw new Error('Enter a Lichess username.');
  }

  let res: Response;
  try {
    res = await fetchImpl(
      `https://lichess.org/api/games/user/${encodeURIComponent(cleanUser)}?max=20&pgnInJson=true&clocks=false&evals=false`,
      {
        headers: {
          Accept: 'application/x-ndjson',
        },
      }
    );
  } catch {
    throw new Error('Network error reaching Lichess API. Check your internet connection.');
  }

  if (!res.ok) {
    throw mapHttpError('Lichess', cleanUser, res.status);
  }

  const text = await res.text();
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  const imported: ImportedGameSummary[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    let parsed: LichessGame;
    try {
      parsed = JSON.parse(line) as LichessGame;
    } catch {
      continue;
    }

    if (!parsed.pgn || !parsed.pgn.trim()) continue;

    const white =
      parsed.players?.white?.user?.name ??
      (parsed.players?.white?.aiLevel ? `Stockfish Lv.${parsed.players.white.aiLevel}` : 'White');
    const black =
      parsed.players?.black?.user?.name ??
      (parsed.players?.black?.aiLevel ? `Stockfish Lv.${parsed.players.black.aiLevel}` : 'Black');

    imported.push({
      id: parsed.id ?? `lichess-${i}`,
      source: 'lichess',
      white,
      black,
      result: lichessResult(parsed),
      date: formatEpochDate(parsed.createdAt, false),
      timeControl: parsed.speed ?? parsed.perf ?? 'standard',
      pgn: parsed.pgn,
      userSide: detectUserSide(cleanUser, white, black),
    });
  }

  return imported;
}
