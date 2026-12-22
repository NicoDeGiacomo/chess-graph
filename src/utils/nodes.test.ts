import { describe, it, expect } from 'vitest';
import { findMoveTarget } from './nodes.ts';
import { NODE_COLORS, type RepertoireNode } from '../types/index.ts';

function node(id: string, move: string | null, fields: Partial<RepertoireNode> = {}): RepertoireNode {
  return {
    id,
    repertoireId: 'rep-1',
    move,
    fen: 'fen',
    comment: '',
    color: NODE_COLORS.DEFAULT,
    tags: [],
    parentId: null,
    childIds: [],
    transpositionEdges: [],
    arrows: [],
    highlightedSquares: [],
    ...fields,
  };
}

describe('findMoveTarget', () => {
  const root = node('root', null, {
    childIds: ['e4', 'd4'],
    transpositionEdges: [{ targetId: 'e4', move: 'Nf3' }],
  });
  const nodesMap = new Map([
    ['root', root],
    ['e4', node('e4', 'e4', { parentId: 'root' })],
    ['d4', node('d4', 'd4', { parentId: 'root' })],
  ]);

  it('finds the child that the move leads to', () => {
    expect(findMoveTarget(root, 'd4', nodesMap)).toBe('d4');
  });

  it('finds the node that a transposition with the move leads to', () => {
    expect(findMoveTarget(root, 'Nf3', nodesMap)).toBe('e4');
  });

  it('finds nothing for a move the graph does not have', () => {
    expect(findMoveTarget(root, 'c4', nodesMap)).toBeUndefined();
  });
});
