import { describe, expect, it } from 'vitest';
import { explainMove } from '../analysis/explainer';
import { MoveTree } from '../chess/moveTree';

describe('explainer', () => {
  it('explains a blunder that allows a forced mate', () => {
    const tree = MoveTree.fromPgn('1. e4 e5 2. Qh5 Nc6 3. Bc4 Nf6 4. Qxf7# *');
    const mainline = tree.getMainline();
    const beforeNf6 = mainline[5]!; // after 3. Bc4
    const afterNf6 = mainline[6]!; // after 3... Nf6??

    const explanation = explainMove({
      fenBefore: beforeNf6.fen,
      fenAfter: afterNf6.fen,
      playedSan: 'Nf6',
      playedUci: 'g8f6',
      moverColor: 'black',
      classification: 'blunder',
      evalBefore: { type: 'cp', value: 30 },
      evalAfter: { type: 'mate', value: 1 },
      bestMoveUci: 'g7g6',
      bestPvUci: ['g7g6', 'h5f3', 'g8f6'],
      followUpPvUci: ['h5f7'],
    });

    expect(explanation.headline).toContain('Blunder');
    expect(explanation.headline).toContain('Nf6');
    expect(explanation.detail).toContain('mate in 1');
    expect(explanation.detail).toContain('Qxf7#');
    expect(explanation.bestMoveSan).toBe('g6');
    expect(explanation.followUpStartFen).toBe(beforeNf6.fen);
    expect(explanation.followUpSan[0]).toContain('g6');
  });

  it('explains a missed forced mate', () => {
    const tree = MoveTree.fromPgn('1. e4 e5 2. Qh5 Nc6 3. Bc4 g6 4. Qf3 *');
    const mainline = tree.getMainline();
    const prev = mainline[5]!;
    const curr = mainline[6]!;

    const explanation = explainMove({
      fenBefore: prev.fen,
      fenAfter: curr.fen,
      playedSan: 'g6',
      playedUci: 'g7g6',
      moverColor: 'black',
      classification: 'blunder',
      evalBefore: { type: 'mate', value: -2 },
      evalAfter: { type: 'cp', value: 150 },
      bestMoveUci: 'd8e7',
      bestPvUci: ['d8e7'],
      followUpPvUci: ['h5f3'],
    });

    expect(explanation.detail).toContain('Missed a forced mate in 2');
    expect(explanation.detail).toContain('Qe7');
  });

  it('explains book and brilliant moves cleanly', () => {
    const tree = MoveTree.fromPgn('1. e4 e5 2. Nf3 d6 *');
    const mainline = tree.getMainline();
    const bookExp = explainMove({
      fenBefore: mainline[3]!.fen,
      fenAfter: mainline[4]!.fen,
      playedSan: 'd6',
      playedUci: 'd7d6',
      moverColor: 'black',
      classification: 'book',
      evalBefore: { type: 'cp', value: 25 },
      evalAfter: { type: 'cp', value: 35 },
      bestMoveUci: 'b8c6',
      bestPvUci: ['b8c6'],
      openingName: 'C41 Philidor Defense',
    });

    expect(bookExp.headline).toContain('Book');
    expect(bookExp.detail).toContain('C41 Philidor Defense');

    const brilliantExp = explainMove({
      fenBefore: mainline[0]!.fen,
      fenAfter: mainline[1]!.fen,
      playedSan: 'Nxb5',
      playedUci: 'c3b5',
      moverColor: 'white',
      classification: 'brilliant',
      evalBefore: { type: 'cp', value: 300 },
      evalAfter: { type: 'cp', value: 320 },
      bestMoveUci: 'c3b5',
      bestPvUci: ['c3b5'],
    });
    expect(brilliantExp.headline).toContain('!!');
    expect(brilliantExp.detail).toContain('Brilliant sacrifice');
  });
});
