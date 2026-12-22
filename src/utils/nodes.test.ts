import { describe, it, expect } from 'vitest';
import { changesNode, findMoveTarget } from './nodes.ts';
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

describe('changesNode', () => {
  const e4 = node('e4', 'e4', {
    comment: 'Main line',
    color: NODE_COLORS.GREEN,
    tags: ['sharp', 'gambit'],
    arrows: [{ startSquare: 'g1', endSquare: 'f3', color: 'green' }],
    highlightedSquares: [{ square: 'e5', color: 'red' }],
  });

  it('is false for the values the node has already', () => {
    expect(changesNode(e4, {
      comment: 'Main line',
      color: NODE_COLORS.GREEN,
      tags: ['sharp', 'gambit'],
      arrows: [{ startSquare: 'g1', endSquare: 'f3', color: 'green' }],
      highlightedSquares: [{ square: 'e5', color: 'red' }],
    })).toBe(false);
  });

  it('is false for no values', () => {
    expect(changesNode(e4, {})).toBe(false);
  });

  it('is true for a new comment', () => {
    expect(changesNode(e4, { comment: 'Main line!' })).toBe(true);
  });

  it('is true for a new color', () => {
    expect(changesNode(e4, { color: NODE_COLORS.RED })).toBe(true);
  });

  it('is true for the same tags in another order, which shows them in that order', () => {
    expect(changesNode(e4, { tags: ['gambit', 'sharp'] })).toBe(true);
  });

  it('is true for one more arrow', () => {
    expect(changesNode(e4, {
      arrows: [
        { startSquare: 'g1', endSquare: 'f3', color: 'green' },
        { startSquare: 'f1', endSquare: 'c4', color: 'green' },
      ],
    })).toBe(true);
  });

  it('is true for no highlighted squares on a node that has one', () => {
    expect(changesNode(e4, { highlightedSquares: [] })).toBe(true);
  });

  it('is true when one value is new and another is the same', () => {
    expect(changesNode(e4, { comment: 'Main line', color: NODE_COLORS.RED })).toBe(true);
  });
});
