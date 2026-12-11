import { describe, expect, it, vi } from 'vitest';
import { fetchChessComGames, fetchLichessGames, type FetchLike } from '../chess/pgnImporter';

describe('pgnImporter', () => {
  it('fetches and normalizes Chess.com archive games newest-first', async () => {
    const mockFetch: FetchLike = vi.fn(async (input) => {
      const url = String(input);
      if (url.endsWith('/games/archives')) {
        return new Response(
          JSON.stringify({
            archives: [
              'https://api.chess.com/pub/player/hikaru/games/2026/10',
              'https://api.chess.com/pub/player/hikaru/games/2026/11',
            ],
          }),
          { status: 200 }
        );
      }

      return new Response(
        JSON.stringify({
          games: [
            {
              uuid: 'old-game',
              end_time: 1700000000,
              time_class: 'blitz',
              white: { username: 'Hikaru', result: 'win' },
              black: { username: 'Opponent1', result: 'resigned' },
              pgn: '1. e4 e5 1-0',
            },
            {
              uuid: 'new-game',
              end_time: 1700005000,
              time_class: 'bullet',
              white: { username: 'Opponent2', result: 'checkmated' },
              black: { username: 'Hikaru', result: 'win' },
              pgn: '1. d4 d5 0-1',
            },
          ],
        }),
        { status: 200 }
      );
    });

    const games = await fetchChessComGames('Hikaru', mockFetch);
    expect(games).toHaveLength(2);
    expect(games[0]?.id).toBe('new-game');
    expect(games[0]?.source).toBe('chesscom');
    expect(games[0]?.result).toBe('0-1');
    expect(games[0]?.userSide).toBe('black');
    expect(games[0]?.timeControl).toBe('bullet');
    expect(games[1]?.id).toBe('old-game');
    expect(games[1]?.result).toBe('1-0');
    expect(games[1]?.userSide).toBe('white');
  });

  it('fetches and parses Lichess NDJSON games', async () => {
    const ndjson = [
      JSON.stringify({
        id: 'lich1',
        speed: 'rapid',
        winner: 'white',
        createdAt: 1700000000000,
        players: { white: { user: { name: 'DrNykterstein' } }, black: { user: { name: 'Foe' } } },
        pgn: '1. e4 c5 1-0',
      }),
      JSON.stringify({
        id: 'lich2',
        speed: 'blitz',
        status: 'draw',
        createdAt: 1700001000000,
        players: { white: { user: { name: 'Foe2' } }, black: { user: { name: 'DrNykterstein' } } },
        pgn: '1. d4 Nf6 1/2-1/2',
      }),
    ].join('\n');

    const mockFetch: FetchLike = vi.fn(async (_url, init) => {
      expect((init?.headers as Record<string, string>)?.Accept).toBe('application/x-ndjson');
      return new Response(ndjson, { status: 200 });
    });

    const games = await fetchLichessGames('DrNykterstein', mockFetch);
    expect(games).toHaveLength(2);
    expect(games[0]?.id).toBe('lich1');
    expect(games[0]?.source).toBe('lichess');
    expect(games[0]?.result).toBe('1-0');
    expect(games[1]?.result).toBe('1/2-1/2');
  });

  it('surfaces clean 404 and network errors', async () => {
    const notFoundFetch: FetchLike = vi.fn(async () => new Response('Not Found', { status: 404 }));
    await expect(fetchChessComGames('missing_user', notFoundFetch)).rejects.toThrow(
      /not found/i
    );
    await expect(fetchLichessGames('missing_user', notFoundFetch)).rejects.toThrow(/not found/i);

    const networkFailFetch: FetchLike = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    await expect(fetchLichessGames('anyone', networkFailFetch)).rejects.toThrow(/Network error/i);
  });
});
