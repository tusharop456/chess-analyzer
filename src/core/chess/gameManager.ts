import { Chess, type Position } from 'chessops/chess';
import { chessgroundDests } from 'chessops/compat';
import { makeFen, parseFen } from 'chessops/fen';
import { makeSanAndPlay } from 'chessops/san';
import { isNormal, type Color, type Move, type Role, type SquareName } from 'chessops/types';
import { makeSquare, makeUci, parseSquare, parseUci, squareFile } from 'chessops/util';

export type BoardDests = Map<SquareName, SquareName[]>;

export interface PositionSnapshot {
  fen: string;
  turn: Color;
  isCheck: boolean;
  checkKingSquare: SquareName | undefined;
  dests: BoardDests;
  isGameOver: boolean;
  outcomeText: string | null;
}

export const SAMPLE_PGN = `[Event "Opera House Game"]
[Site "Paris FRA"]
[Date "1858.11.02"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;

export function getCheckKingSquare(pos: Position): SquareName | undefined {
  if (!pos.isCheck()) return undefined;
  const kingSq = pos.board.kingOf(pos.turn);
  return kingSq !== undefined ? makeSquare(kingSq) : undefined;
}

export function getOutcomeText(pos: Position): string | null {
  if (pos.isCheckmate()) {
    return pos.turn === 'white' ? '0-1 (Checkmate)' : '1-0 (Checkmate)';
  }
  if (pos.isStalemate()) {
    return '1/2-1/2 (Stalemate)';
  }
  if (pos.isInsufficientMaterial()) {
    return '1/2-1/2 (Insufficient material)';
  }
  return null;
}

export function snapshotPosition(pos: Position): PositionSnapshot {
  return {
    fen: makeFen(pos.toSetup()),
    turn: pos.turn,
    isCheck: pos.isCheck(),
    checkKingSquare: getCheckKingSquare(pos),
    dests: chessgroundDests(pos),
    isGameOver: pos.isEnd(),
    outcomeText: getOutcomeText(pos),
  };
}

export function positionFromFen(fen: string): Chess | null {
  const setupRes = parseFen(fen);
  if (setupRes.isErr) return null;
  const posRes = Chess.fromSetup(setupRes.value);
  if (posRes.isErr) return null;
  return posRes.value;
}

export function resolveBoardMove(
  pos: Position,
  orig: SquareName,
  dest: SquareName,
  promotion: Role = 'queen'
): Move | null {
  const fromSq = parseSquare(orig);
  const toSq = parseSquare(dest);
  if (fromSq === undefined || toSq === undefined) return null;

  const piece = pos.board.get(fromSq);
  if (!piece) return null;

  let move: Move = { from: fromSq, to: toSq };
  if (piece.role === 'king' && !pos.isLegal(move)) {
    const fileDiff = squareFile(toSq) - squareFile(fromSq);
    if (fileDiff === 2) {
      move = { from: fromSq, to: (toSq + 1) as typeof toSq };
    } else if (fileDiff === -2) {
      move = { from: fromSq, to: (toSq - 2) as typeof toSq };
    }
  }

  const isPromotionRank =
    piece.role === 'pawn' &&
    ((pos.turn === 'white' && dest.endsWith('8')) || (pos.turn === 'black' && dest.endsWith('1')));
  if (isPromotionRank) {
    move = { from: fromSq, to: toSq, promotion };
  }

  return pos.isLegal(move) ? move : null;
}

export function moveLastSquares(
  move: Move,
  fallbackOrig?: SquareName,
  fallbackDest?: SquareName
): [SquareName, SquareName] | undefined {
  if (fallbackOrig && fallbackDest) {
    return [fallbackOrig, fallbackDest];
  }
  if (isNormal(move)) {
    return [makeSquare(move.from), makeSquare(move.to)];
  }
  return undefined;
}

export function makeUciAndSan(pos: Position, move: Move): { uci: string; san: string; moverColor: Color; moveNumber: number } {
  const moverColor = pos.turn;
  const moveNumber = pos.fullmoves;
  const uci = makeUci(move);
  const san = makeSanAndPlay(pos, move);
  return { uci, san, moverColor, moveNumber };
}

/**
 * Converts a Stockfish UCI Principal Variation (PV) into numbered SAN notation
 * relative to the given FEN position.
 */
export function formatPvAsSan(fen: string, pvUci: string[], maxPlies = 8): string {
  if (pvUci.length === 0) return '';

  const pos = positionFromFen(fen);
  if (!pos) return pvUci.slice(0, maxPlies).join(' ');

  const parts: string[] = [];
  const limit = Math.min(pvUci.length, maxPlies);

  for (let i = 0; i < limit; i++) {
    const uciStr = pvUci[i];
    if (!uciStr) break;
    const move = parseUci(uciStr);
    if (!move || !pos.isLegal(move)) break;

    const moveNum = pos.fullmoves;
    const isWhite = pos.turn === 'white';
    const san = makeSanAndPlay(pos, move);

    if (isWhite) {
      parts.push(`${moveNum}. ${san}`);
    } else if (i === 0) {
      parts.push(`${moveNum}... ${san}`);
    } else {
      parts.push(san);
    }
  }

  return parts.join(' ');
}
