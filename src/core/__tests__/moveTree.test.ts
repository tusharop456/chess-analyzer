import { describe, expect, it } from 'vitest';
import { MoveTree } from '../chess/moveTree';

const PGN_WITH_VARIATIONS = `[Event "Test Variations"]
[White "Player A"]
[Black "Player B"]
[Result "*"]

1. e4 e5 (1... c5 2. Nf3 Nc6 (2... d6 3. d4)) 2. Nf3 Nc6 3. Bb5 *`;

describe('MoveTree', () => {
  it('parses PGN with nested variations and navigates mainline and sidelines', () => {
    const tree = MoveTree.fromPgn(PGN_WITH_VARIATIONS);
    expect(tree.error).toBeNull();
    expect(tree.currentNode.ply).toBe(0);

    // 1. e4
    expect(tree.goNext()).toBe(true);
    expect(tree.currentNode.san).toBe('e4');
    expect(tree.currentNode.children).toHaveLength(2);
    expect(tree.currentNode.children.map((c) => c.san)).toEqual(['e5', 'c5']);

    // Jump into 1... c5 sideline
    const c5Node = tree.currentNode.children[1]!;
    expect(tree.goToNode(c5Node.id)).toBe(true);
    expect(tree.currentNode.san).toBe('c5');
    expect(tree.currentNode.ply).toBe(2);

    // Follow 2. Nf3 in Sicilian sideline
    expect(tree.goNext()).toBe(true);
    expect(tree.currentNode.san).toBe('Nf3');
    expect(tree.currentNode.children.map((c) => c.san)).toEqual(['Nc6', 'd6']);

    // Follow nested 2... d6 -> 3. d4
    const d6Node = tree.currentNode.children[1]!;
    expect(tree.goToNode(d6Node.id)).toBe(true);
    expect(tree.goNext()).toBe(true);
    expect(tree.currentNode.san).toBe('d4');
    expect(tree.currentNode.ply).toBe(5);

    // Back to start, then goEnd follows mainline (1. e4 e5 2. Nf3 Nc6 3. Bb5)
    tree.goStart();
    expect(tree.goEnd()).toBe(true);
    expect(tree.currentNode.san).toBe('Bb5');
    expect(tree.currentNode.ply).toBe(5);
  });

  it('branches a new legal move mid-game without overwriting the mainline', () => {
    const tree = MoveTree.fromPgn('1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 *');

    // Step to ply 4 (after 2... Nc6)
    tree.goToNode(tree.root.children[0]!.children[0]!.children[0]!.children[0]!.id);
    expect(tree.currentNode.san).toBe('Nc6');
    expect(tree.currentNode.children.map((c) => c.san)).toEqual(['Bb5']);

    // Play Italian Game 3. Bc4 -> creates sideline without destroying 3. Bb5
    const bc4 = tree.playMove('f1', 'c4');
    expect(bc4).not.toBeNull();
    expect(bc4?.san).toBe('Bc4');
    expect(tree.currentNode.id).toBe(bc4?.id);

    // Step back to Nc6 and verify both Bb5 and Bc4 exist
    expect(tree.goPrev()).toBe(true);
    expect(tree.currentNode.children.map((c) => c.san)).toEqual(['Bb5', 'Bc4']);

    // Playing Bc4 again navigates to the existing variation instead of duplicating
    const bc4Again = tree.playMove('f1', 'c4');
    expect(bc4Again?.id).toBe(bc4?.id);
    tree.goPrev();
    expect(tree.currentNode.children).toHaveLength(2);
  });

  it('supports promoteVariation and deleteVariation safely', () => {
    const tree = MoveTree.fromPgn('1. e4 e5 (1... c5 2. d4) 2. Nf3 *');
    const e4 = tree.root.children[0]!;
    const c5 = e4.children[1]!;

    // Promote 1... c5 to mainline
    expect(tree.promoteVariation(c5.id)).toBe(true);
    expect(e4.children.map((c) => c.san)).toEqual(['c5', 'e5']);

    // Navigate into 2. d4 inside c5 branch, then delete c5 -> cursor moves to parent (e4)
    const d4 = c5.children[0]!;
    tree.goToNode(d4.id);
    expect(tree.deleteVariation(c5.id)).toBe(true);
    expect(tree.currentNode.id).toBe(e4.id);
    expect(e4.children.map((c) => c.san)).toEqual(['e5']);
  });
});
