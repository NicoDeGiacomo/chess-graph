import { describe, it, expect } from 'vitest';
import { copyRepertoire } from './copyRepertoire.ts';
import type { Repertoire, RepertoireNode } from '../types/index.ts';

const repertoire: Repertoire = {
  id: 'rep',
  name: 'Réti',
  side: 'black',
  rootNodeId: 'root',
  folderId: 'folder',
  createdAt: 1,
  updatedAt: 2,
};

function makeNode(id: string, overrides: Partial<RepertoireNode> = {}): RepertoireNode {
  return {
    id,
    repertoireId: 'rep',
    move: id,
    fen: `fen after ${id}`,
    comment: '',
    color: '#3f3f46',
    tags: [],
    parentId: null,
    childIds: [],
    transpositionEdges: [],
    arrows: [],
    highlightedSquares: [],
    ...overrides,
  };
}

// 1. Nf3 d5 2. d4 and 1. d4 d5, where 2. Nf3 goes back to the first line
const nodes: RepertoireNode[] = [
  makeNode('root', { move: null, childIds: ['Nf3', 'd4'] }),
  makeNode('Nf3', { parentId: 'root', childIds: ['Nf3 d5'] }),
  makeNode('Nf3 d5', { parentId: 'Nf3', childIds: ['Nf3 d5 d4'] }),
  makeNode('Nf3 d5 d4', { parentId: 'Nf3 d5' }),
  makeNode('d4', { parentId: 'root', childIds: ['d4 d5'] }),
  makeNode('d4 d5', {
    parentId: 'd4',
    transpositionEdges: [{ targetId: 'Nf3 d5 d4', move: 'Nf3' }],
  }),
];

/** Finds a copied node by the position it holds, which copying keeps. */
function copyOf(id: string, copies: RepertoireNode[]): RepertoireNode {
  return copies.find((n) => n.fen === `fen after ${id}`)!;
}

describe('copyRepertoire', () => {
  it('gives the repertoire and every node an ID of their own', () => {
    const copy = copyRepertoire(repertoire, nodes);

    const oldIds = ['rep', ...nodes.map((n) => n.id)];
    const newIds = [copy.repertoire.id, ...copy.nodes.map((n) => n.id)];
    expect(new Set(newIds).size).toBe(7);
    expect(newIds.filter((id) => oldIds.includes(id))).toEqual([]);
  });

  it('points the starting node, parents, children and transposition links at the copies', () => {
    const copy = copyRepertoire(repertoire, nodes);
    const idOf = (id: string) => copyOf(id, copy.nodes).id;

    expect(copy.repertoire.rootNodeId).toBe(idOf('root'));
    expect(copy.nodes.every((n) => n.repertoireId === copy.repertoire.id)).toBe(true);
    expect(copyOf('root', copy.nodes).parentId).toBeNull();
    expect(copyOf('root', copy.nodes).childIds).toEqual([idOf('Nf3'), idOf('d4')]);
    expect(copyOf('Nf3 d5', copy.nodes).parentId).toBe(idOf('Nf3'));
    expect(copyOf('d4 d5', copy.nodes).transpositionEdges).toEqual([
      { targetId: idOf('Nf3 d5 d4'), move: 'Nf3' },
    ]);
  });

  it('keeps everything else', () => {
    const annotated = makeNode('root', {
      comment: 'Start here',
      color: '#16a34a',
      tags: ['Main'],
      arrows: [{ startSquare: 'e2', endSquare: 'e4', color: 'green' }],
      highlightedSquares: [{ square: 'e4', color: 'red' }],
    });

    const copy = copyRepertoire(repertoire, [annotated]);

    expect(copy.repertoire).toMatchObject({
      name: 'Réti', side: 'black', folderId: 'folder', createdAt: 1, updatedAt: 2,
    });
    expect(copy.nodes[0]).toMatchObject({
      move: 'root',
      fen: 'fen after root',
      comment: 'Start here',
      color: '#16a34a',
      tags: ['Main'],
      arrows: [{ startSquare: 'e2', endSquare: 'e4', color: 'green' }],
      highlightedSquares: [{ square: 'e4', color: 'red' }],
    });
  });

  it('gives different IDs each time', () => {
    const first = copyRepertoire(repertoire, nodes);
    const second = copyRepertoire(repertoire, nodes);

    const firstIds = new Set(first.nodes.map((n) => n.id));
    expect(second.repertoire.id).not.toBe(first.repertoire.id);
    expect(second.nodes.some((n) => firstIds.has(n.id))).toBe(false);
  });

  it('does not change the original', () => {
    const before = structuredClone({ repertoire, nodes });
    copyRepertoire(repertoire, nodes);
    expect({ repertoire, nodes }).toEqual(before);
  });

  it('drops links to nodes the repertoire does not have', () => {
    const copy = copyRepertoire(repertoire, [
      makeNode('root', {
        childIds: ['gone', 'e4'],
        transpositionEdges: [{ targetId: 'gone', move: 'd4' }],
      }),
      makeNode('e4', { parentId: 'root' }),
      makeNode('stray', { parentId: 'gone' }),
    ]);

    expect(copyOf('root', copy.nodes).childIds).toEqual([copyOf('e4', copy.nodes).id]);
    expect(copyOf('root', copy.nodes).transpositionEdges).toEqual([]);
    expect(copyOf('stray', copy.nodes).parentId).toBeNull();
  });
});
