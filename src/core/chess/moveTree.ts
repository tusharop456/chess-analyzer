import { Chess, type Position } from 'chessops/chess';
import { parsePgn, startingPosition, type ChildNode, type PgnNodeData } from 'chessops/pgn';
import { parseSan } from 'chessops/san';
import type { Color, Move, Role, SquareName } from 'chessops/types';
import { parseUci } from 'chessops/util';
import {
  makeUciAndSan,
  moveLastSquares,
  positionFromFen,
  resolveBoardMove,
  snapshotPosition,
  type BoardDests,
} from './gameManager';

export interface MoveNode {
  id: string;
  san: string | null;
  uci: string | null;
  fen: string;
  parentId: string | null;
  children: MoveNode[];
  ply: number;
  moveNumber: number;
  moverColor: Color | null;
  turn: Color;
  isCheck: boolean;
  checkKingSquare: SquareName | undefined;
  lastMove: [SquareName, SquareName] | undefined;
  dests: BoardDests;
  isGameOver: boolean;
  outcomeText: string | null;
}

export class MoveTree {
  public readonly root: MoveNode;
  public readonly headers: Record<string, string>;
  public readonly result: string;
  public readonly error: string | null;

  private _currentId: string;
  private nextIdSeq = 1;
  private nodeMap = new Map<string, MoveNode>();

  private constructor(
    root: MoveNode,
    headers: Record<string, string>,
    result: string,
    error: string | null,
    initialNodeMap: Map<string, MoveNode>,
    nextIdSeq: number
  ) {
    this.root = root;
    this.headers = headers;
    this.result = result;
    this.error = error;
    this.nodeMap = initialNodeMap;
    this.nextIdSeq = nextIdSeq;
    this._currentId = root.id;
  }

  public static createInitial(): MoveTree {
    const pos = Chess.default();
    const snap = snapshotPosition(pos);
    const root: MoveNode = {
      id: 'n0',
      san: null,
      uci: null,
      fen: snap.fen,
      parentId: null,
      children: [],
      ply: 0,
      moveNumber: pos.fullmoves,
      moverColor: null,
      turn: snap.turn,
      isCheck: snap.isCheck,
      checkKingSquare: snap.checkKingSquare,
      lastMove: undefined,
      dests: snap.dests,
      isGameOver: snap.isGameOver,
      outcomeText: snap.outcomeText,
    };

    const map = new Map<string, MoveNode>([[root.id, root]]);
    return new MoveTree(root, {}, '*', null, map, 1);
  }

  public static fromPgn(pgnText: string): MoveTree {
    const trimmed = pgnText.trim();
    if (!trimmed) {
      const empty = MoveTree.createInitial();
      return new MoveTree(empty.root, {}, '*', 'Paste a PGN string to load a game.', empty.nodeMap, 1);
    }

    const games = parsePgn(trimmed);
    const firstGame = games[0];
    if (!firstGame) {
      const empty = MoveTree.createInitial();
      return new MoveTree(empty.root, {}, '*', 'Could not parse PGN input.', empty.nodeMap, 1);
    }

    const startRes = startingPosition(firstGame.headers);
    if (startRes.isErr) {
      const empty = MoveTree.createInitial();
      return new MoveTree(
        empty.root,
        {},
        '*',
        `Invalid starting position in PGN: ${startRes.error.message}`,
        empty.nodeMap,
        1
      );
    }

    const headers: Record<string, string> = {};
    for (const [k, v] of firstGame.headers.entries()) {
      headers[k] = v;
    }

    const startPos = startRes.value;
    const startSnap = snapshotPosition(startPos);
    const root: MoveNode = {
      id: 'n0',
      san: null,
      uci: null,
      fen: startSnap.fen,
      parentId: null,
      children: [],
      ply: 0,
      moveNumber: startPos.fullmoves,
      moverColor: null,
      turn: startSnap.turn,
      isCheck: startSnap.isCheck,
      checkKingSquare: startSnap.checkKingSquare,
      lastMove: undefined,
      dests: startSnap.dests,
      isGameOver: startSnap.isGameOver,
      outcomeText: startSnap.outcomeText,
    };

    const nodeMap = new Map<string, MoveNode>([[root.id, root]]);
    let seq = 1;
    let parseError: string | null = null;

    const buildChildren = (
      pgnChildren: ChildNode<PgnNodeData>[],
      parentNode: MoveNode,
      parentPos: Position
    ): void => {
      for (const pgnChild of pgnChildren) {
        const childPos = parentPos.clone();
        const move = parseSan(childPos, pgnChild.data.san);
        if (!move) {
          if (!parseError) {
            parseError = `Stopped at illegal or unrecognized move "${pgnChild.data.san}" (ply ${parentNode.ply + 1}).`;
          }
          continue;
        }

        const { uci, san, moverColor, moveNumber } = makeUciAndSan(childPos, move);
        const snap = snapshotPosition(childPos);
        const id = `n${seq++}`;

        const node: MoveNode = {
          id,
          san,
          uci,
          fen: snap.fen,
          parentId: parentNode.id,
          children: [],
          ply: parentNode.ply + 1,
          moveNumber,
          moverColor,
          turn: snap.turn,
          isCheck: snap.isCheck,
          checkKingSquare: snap.checkKingSquare,
          lastMove: moveLastSquares(move),
          dests: snap.dests,
          isGameOver: snap.isGameOver,
          outcomeText: snap.outcomeText,
        };

        parentNode.children.push(node);
        nodeMap.set(id, node);

        if (pgnChild.children.length > 0) {
          buildChildren(pgnChild.children, node, childPos);
        }
      }
    };

    buildChildren(firstGame.moves.children, root, startPos);

    return new MoveTree(
      root,
      headers,
      headers['Result'] ?? '*',
      parseError,
      nodeMap,
      seq
    );
  }

  public get currentId(): string {
    return this._currentId;
  }

  public get currentNode(): MoveNode {
    return this.nodeMap.get(this._currentId) ?? this.root;
  }

  public getNode(id: string): MoveNode | undefined {
    return this.nodeMap.get(id);
  }

  public getPathToCurrent(): MoveNode[] {
    const path: MoveNode[] = [];
    let cursor: MoveNode | undefined = this.currentNode;
    while (cursor) {
      path.push(cursor);
      cursor = cursor.parentId ? this.nodeMap.get(cursor.parentId) : undefined;
    }
    return path.reverse();
  }

  public getActiveBranchTotalPlies(): number {
    let cursor = this.currentNode;
    while (cursor.children.length > 0) {
      cursor = cursor.children[0]!;
    }
    return cursor.ply;
  }

  public getMainline(): MoveNode[] {
    const nodes: MoveNode[] = [this.root];
    let cursor = this.root.children[0];
    while (cursor) {
      nodes.push(cursor);
      cursor = cursor.children[0];
    }
    return nodes;
  }

  public playMove(orig: SquareName, dest: SquareName, promotion: Role = 'queen'): MoveNode | null {
    const parent = this.currentNode;
    const pos = positionFromFen(parent.fen);
    if (!pos) return null;

    const move = resolveBoardMove(pos, orig, dest, promotion);
    if (!move) return null;

    return this.appendOrSelectMove(parent, pos, move, orig, dest);
  }

  public playUci(uciMove: string): MoveNode | null {
    const parent = this.currentNode;
    const pos = positionFromFen(parent.fen);
    if (!pos) return null;

    const move = parseUci(uciMove);
    if (!move || !pos.isLegal(move)) return null;

    return this.appendOrSelectMove(parent, pos, move);
  }

  public goNext(): boolean {
    const next = this.currentNode.children[0];
    if (!next) return false;
    this._currentId = next.id;
    return true;
  }

  public goPrev(): boolean {
    const parentId = this.currentNode.parentId;
    if (!parentId) return false;
    this._currentId = parentId;
    return true;
  }

  public goStart(): boolean {
    if (this._currentId === this.root.id) return false;
    this._currentId = this.root.id;
    return true;
  }

  public goEnd(): boolean {
    let cursor = this.currentNode;
    if (cursor.children.length === 0) return false;
    while (cursor.children.length > 0) {
      cursor = cursor.children[0]!;
    }
    this._currentId = cursor.id;
    return true;
  }

  public goToNode(id: string): boolean {
    if (!this.nodeMap.has(id)) return false;
    this._currentId = id;
    return true;
  }

  public promoteVariation(id: string): boolean {
    const node = this.nodeMap.get(id);
    if (!node || !node.parentId) return false;
    const parent = this.nodeMap.get(node.parentId);
    if (!parent) return false;

    const idx = parent.children.findIndex((child) => child.id === id);
    if (idx <= 0) return false;

    parent.children.splice(idx, 1);
    parent.children.unshift(node);
    return true;
  }

  public deleteVariation(id: string): boolean {
    if (id === this.root.id) return false;
    const node = this.nodeMap.get(id);
    if (!node || !node.parentId) return false;
    const parent = this.nodeMap.get(node.parentId);
    if (!parent) return false;

    const idx = parent.children.findIndex((child) => child.id === id);
    if (idx === -1) return false;

    let moveCursorToParent = false;
    const removeSubtree = (target: MoveNode) => {
      if (target.id === this._currentId) {
        moveCursorToParent = true;
      }
      for (const child of target.children) {
        removeSubtree(child);
      }
      this.nodeMap.delete(target.id);
    };

    removeSubtree(node);
    parent.children.splice(idx, 1);

    if (moveCursorToParent) {
      this._currentId = parent.id;
    }
    return true;
  }

  private appendOrSelectMove(
    parent: MoveNode,
    pos: Position,
    move: Move,
    fallbackOrig?: SquareName,
    fallbackDest?: SquareName
  ): MoveNode {
    const { uci, san, moverColor, moveNumber } = makeUciAndSan(pos, move);

    const existing = parent.children.find((child) => child.uci === uci);
    if (existing) {
      this._currentId = existing.id;
      return existing;
    }

    const snap = snapshotPosition(pos);
    const id = `n${this.nextIdSeq++}`;
    const node: MoveNode = {
      id,
      san,
      uci,
      fen: snap.fen,
      parentId: parent.id,
      children: [],
      ply: parent.ply + 1,
      moveNumber,
      moverColor,
      turn: snap.turn,
      isCheck: snap.isCheck,
      checkKingSquare: snap.checkKingSquare,
      lastMove: moveLastSquares(move, fallbackOrig, fallbackDest),
      dests: snap.dests,
      isGameOver: snap.isGameOver,
      outcomeText: snap.outcomeText,
    };

    parent.children.push(node);
    this.nodeMap.set(id, node);
    this._currentId = id;
    return node;
  }
}
