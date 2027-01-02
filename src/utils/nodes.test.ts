import { describe, it, expect } from 'vitest';
import { changesNode, descendantIds, findMoveTarget } from './nodes.ts';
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

describe('descendantIds', () => {
  // 1. e4 e5 2. Nf3, and 1. d4, with a transposition from d4 to e5
  const nodesMap = new Map([
    ['root', node('root', null, { childIds: ['e4', 'd4'] })],
    ['e4', node('e4', 'e4', { parentId: 'root', childIds: ['e5'] })],
    ['e5', node('e5', 'e5', { parentId: 'e4', childIds: ['Nf3'] })],
    ['Nf3', node('Nf3', 'Nf3', { parentId: 'e5' })],
    ['d4', node('d4', 'd4', { parentId: 'root', transpositionEdges: [{ targetId: 'e5', move: 'e5' }] })],
  ]);

  it('gives every move after a node, to the end of each line, without the node', () => {
    expect(descendantIds('root', nodesMap)).toEqual(new Set(['e4', 'e5', 'Nf3', 'd4']));
    expect(descendantIds('e4', nodesMap)).toEqual(new Set(['e5', 'Nf3']));
  });

  it('leaves out the nodes that a transposition leads to', () => {
    expect(descendantIds('d4', nodesMap)).toEqual(new Set());
  });

  it('gives nothing for a node that is not in the graph', () => {
    expect(descendantIds('gone', nodesMap)).toEqual(new Set());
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
