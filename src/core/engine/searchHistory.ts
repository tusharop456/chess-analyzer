import type { MoveNode } from '../chess/moveTree';
import { positionFromFen, snapshotPosition } from '../chess/gameManager';
import { isNormal } from 'chessops/types';
import { makeUci, parseSquare, parseUci, squareFile } from 'chessops/util';

export interface SearchHistory {
  baseFen: string;
  moves: string[];
}

export function historyForPath(path: Pick<MoveNode, 'fen' | 'uci'>[], end = path.length - 1): SearchHistory | undefined {
  const final = path[end];
  if (!final) return undefined;
  // A pawn move or capture cannot repeat any earlier position. Preserve the reversible suffix.
  let base = end;
  while (base > 0 && Number(path[base]!.fen.split(' ')[4]) !== 0) base--;
  if (base === end) return undefined;
  return { baseFen: path[base]!.fen, moves: path.slice(base + 1, end + 1).flatMap((node) => node.uci ? [node.uci] : []) };
}

export function evaluationKey(fen: string, history?: SearchHistory): string {
  return 'review-v2:' + JSON.stringify([fen.trim(), history?.baseFen ?? null, history?.moves ?? []]);
}

export function analysisPositionCommand(fen: string, history?: SearchHistory): string {
  const fallback = 'position fen ' + fen;
  if (!history?.moves.length) return fallback;
  const position = positionFromFen(history.baseFen);
  if (!position) return fallback;
  const moves: string[] = [];
  for (const uci of history.moves) {
    const move = parseUci(uci);
    if (!move || !isNormal(move) || !position.isLegal(move)) return fallback;
    const destination = position.board.get(move.to);
    // Chessops stores castling as king-to-rook. Standard Stockfish UCI expects king-to-c/g.
    if (position.board.getRole(move.from) === 'king' && destination?.role === 'rook' && destination.color === position.turn) {
      const file = squareFile(move.to) < squareFile(move.from) ? 'c' : 'g';
      const rank = position.turn === 'white' ? '1' : '8';
      moves.push(makeUci({ ...move, to: parseSquare(file + rank)! }));
    } else {
      moves.push(uci);
    }
    position.play(move);
  }
  if (snapshotPosition(position).fen !== fen) return fallback;
  return 'position fen ' + history.baseFen + ' moves ' + moves.join(' ');
}
