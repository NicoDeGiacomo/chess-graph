import { describe, it, expect } from 'vitest';
import { defaultArrowOptions } from 'react-chessboard';
import { buildExampleRepertoire } from '../db/exampleRepertoire.ts';
import type { NodeColor, Repertoire, RepertoireNode } from '../types/index.ts';
import {
  MAX_SHARED_GRAPH_BYTES,
  MAX_SHARED_GRAPH_NODES,
  prepareSharedGraph,
  readSharedGraph,
  repertoireFromSharedGraph,
  toSharedGraph,
} from './sharedGraph.ts';

/**
 * A graph without its IDs: each position with the moves after it, in order, and each
 * transposition as the moves that lead to its target. Two graphs that only differ in their
 * IDs look the same.
 */
function describeGraph(repertoire: Repertoire, nodes: RepertoireNode[]) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const pathTo = (id: string): string[] => {
    const node = byId.get(id)!;
    return node.parentId ? [...pathTo(node.parentId), node.move!] : [];
  };
  const describeNode = (node: RepertoireNode): unknown => ({
    move: node.move,
    fen: node.fen,
    comment: node.comment,
    color: node.color,
    tags: node.tags,
    arrows: node.arrows,
    highlightedSquares: node.highlightedSquares,
    transpositions: node.transpositionEdges.map((te) => ({ move: te.move, to: pathTo(te.targetId) })),
    children: node.childIds.map((id) => describeNode(byId.get(id)!)),
  });
  return {
    name: repertoire.name,
    side: repertoire.side,
    root: describeNode(byId.get(repertoire.rootNodeId)!),
  };
}

function nodesMapOf(nodes: RepertoireNode[]) {
  return new Map(nodes.map((n) => [n.id, n]));
}

/** What the browser sends, after a trip through JSON as over the network. */
function sent(repertoire: Repertoire, nodes: RepertoireNode[], includeComments = true): unknown {
  return JSON.parse(JSON.stringify(toSharedGraph(repertoire, nodesMapOf(nodes), { includeComments })));
}

function read(data: unknown) {
  const result = readSharedGraph(data);
  if (!result.ok) throw new Error(`Expected a graph, got: ${result.reason}`);
  return repertoireFromSharedGraph(result);
}

describe('sharing a graph', () => {
  const example = buildExampleRepertoire(1000);

  it('reads back the example graph with the same moves, positions, comments, colors, tags, arrows, highlights and transpositions', () => {
    const copy = read(sent(example.repertoire, example.nodes));

    expect(describeGraph(copy.repertoire, copy.nodes)).toEqual(
      describeGraph(example.repertoire, example.nodes),
    );
  });

  it('sends no comment text without comments, and everything else the same', () => {
    const data = sent(example.repertoire, example.nodes, false);
    const copy = read(data);

    const withoutComments = example.nodes.map((n) => ({ ...n, comment: '' }));
    expect(describeGraph(copy.repertoire, copy.nodes)).toEqual(
      describeGraph(example.repertoire, withoutComments),
    );
    const root = example.nodes.find((n) => n.id === example.repertoire.rootNodeId)!;
    expect(JSON.stringify(data)).not.toContain(root.comment);
  });

  it('leaves out the local IDs, the folder and the dates', () => {
    const inFolder = { ...example.repertoire, folderId: 'folder-id', createdAt: 123456, updatedAt: 654321 };
    const text = JSON.stringify(sent(inFolder, example.nodes));

    for (const id of [inFolder.id, 'folder-id', ...example.nodes.map((n) => n.id)]) {
      expect(text).not.toContain(id);
    }
    expect(text).not.toContain('123456');
    expect(text).not.toContain('654321');
    // Positions come back from the moves
    for (const node of example.nodes) {
      expect(text).not.toContain(node.fen.split(' ')[0]);
    }
  });
});

/** A graph as JSON, which a test changes into one the checks must refuse, so any field can hold anything. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Malformed = Record<string, any>;

// The example graph as sent, changed by `change`. Node 1 is 1. e4, node 3 is 2. Nf3, which has three children.
function changed(change: (data: Malformed) => void): unknown {
  const example = buildExampleRepertoire(1000);
  const data = sent(example.repertoire, example.nodes) as Malformed;
  change(data);
  return data;
}

function expectRefused(data: unknown) {
  const result = readSharedGraph(data);
  expect(result.ok).toBe(false);
  if (!result.ok) {
    expect(result.reason).toBeTruthy();
    expect(result.tooBig).toBe(false);
  }
}

describe('readSharedGraph', () => {
  it.each([
    ['null', null],
    ['a string', 'graph'],
    ['an array', []],
  ])('refuses %s', (_case, data) => {
    expectRefused(data);
  });

  it.each<[string, (d: Malformed) => void]>([
    ['another version', (d) => { d.version = 2; }],
    ['no name', (d) => { delete d.name; }],
    ['a name that is a number', (d) => { d.name = 5; }],
    ['a side other than white or black', (d) => { d.side = 'red'; }],
    ['nodes that are not a list', (d) => { d.nodes = {}; }],
    ['no nodes', (d) => { d.nodes = []; }],
    ['a node that is not an object', (d) => { d.nodes[1] = 'e4'; }],
    ['a move that is not text', (d) => { d.nodes[1].move = 4; }],
    ['a move on the starting position', (d) => { d.nodes[0].move = 'e4'; }],
    ['a node after the start without a move', (d) => { d.nodes[1].move = null; }],
    ['a comment that is not text', (d) => { d.nodes[1].comment = ['a']; }],
    ['a color that is not text', (d) => { d.nodes[1].color = 1; }],
    ['tags that are not a list', (d) => { d.nodes[1].tags = 'Main Line'; }],
    ['a tag that is not text', (d) => { d.nodes[1].tags = [7]; }],
    ['arrows that are not a list', (d) => { d.nodes[0].arrows = null; }],
    ['an arrow that is not an object', (d) => { d.nodes[0].arrows = ['e2e4']; }],
    ['an arrow without an end square', (d) => { delete d.nodes[0].arrows[0].endSquare; }],
    ['highlights that are not a list', (d) => { d.nodes[0].highlightedSquares = 'f7'; }],
    ['a highlight whose square is not text', (d) => { d.nodes[0].highlightedSquares = [{ square: 1, color: 'red' }]; }],
    ['children that are not a list', (d) => { d.nodes[0].children = 1; }],
    ['a child that is not a whole number', (d) => { d.nodes[0].children = [1.5]; }],
    ['a child given as text', (d) => { d.nodes[0].children = ['1']; }],
    ['transpositions that are not a list', (d) => { d.nodes[1].transpositions = {}; }],
    ['a transposition without a target', (d) => { d.nodes[1].transpositions = [{ move: 'e5' }]; }],
  ])('refuses a graph with %s', (_case, change) => {
    expectRefused(changed(change));
  });

  it.each<[string, (d: Malformed) => void]>([
    ['a child that is not in the graph', (d) => { d.nodes[3].children.push(d.nodes.length); }],
    ['a negative child', (d) => { d.nodes[3].children.push(-1); }],
    ['the starting position as a child', (d) => { d.nodes[3].children.push(0); }],
    ['a node with two parents', (d) => { d.nodes[2].children.push(d.nodes[3].children[1]); }],
    ['a child listed twice', (d) => { d.nodes[3].children.push(d.nodes[3].children[0]); }],
    ['a node with no parent', (d) => { d.nodes[3].children.pop(); }],
    ['a loop cut off from the start', (d) => {
      // Node 1 leaves the start and lists its own child as its parent
      d.nodes[0].children = [];
      d.nodes[2].children.push(1);
    }],
    ['a transposition to a node that is not in the graph', (d) => {
      d.nodes.at(-1).transpositions[0].target = d.nodes.length;
    }],
  ])('refuses a graph with %s', (_case, change) => {
    expectRefused(changed(change));
  });

  it.each<[string, (d: Malformed) => void]>([
    ['an illegal move', (d) => { d.nodes[1].move = 'e5'; }],
    ['a move that is not chess notation', (d) => { d.nodes[1].move = 'pawn to e4'; }],
    ['a move written from square to square', (d) => { d.nodes[1].move = 'e2e4'; }],
    ['a move written with a check it does not give', (d) => { d.nodes[1].move = 'e4+'; }],
    ['an illegal move deeper in the graph', (d) => { d.nodes.at(-1).move = 'Nc4'; }],
    ['an illegal transposition', (d) => { d.nodes.at(-1).transpositions[0].move = 'Nf5'; }],
    ['a transposition to another position', (d) => { d.nodes.at(-1).transpositions[0].target = 1; }],
  ])('refuses a graph with %s', (_case, change) => {
    expectRefused(changed(change));
  });

  it.each<[string, (d: Malformed) => void]>([
    ['a node color the app does not use', (d) => { d.nodes[1].color = '#123456'; }],
    ['a node color written in capitals', (d) => { d.nodes[1].color = d.nodes[1].color.toUpperCase(); }],
    ['an arrow color the app does not use', (d) => { d.nodes[0].arrows[0].color = 'url(https://example.com)'; }],
    ['a highlight color the app does not use', (d) => { d.nodes[0].highlightedSquares = [{ square: 'e4', color: 'pink' }]; }],
    ['an arrow from a square off the board', (d) => { d.nodes[0].arrows[0].startSquare = 'i2'; }],
    ['an arrow to a square off the board', (d) => { d.nodes[0].arrows[0].endSquare = 'e9'; }],
    ['an arrow to a square in capitals', (d) => { d.nodes[0].arrows[0].endSquare = 'E4'; }],
    ['a highlight on a square off the board', (d) => { d.nodes[0].highlightedSquares = [{ square: 'e44', color: 'red' }]; }],
  ])('refuses a graph with %s', (_case, change) => {
    expectRefused(changed(change));
  });

  /** A graph of one line: the knights go out and back, over and over. */
  function line(length: number) {
    const moves = ['Nf3', 'Nf6', 'Ng1', 'Ng8'];
    return {
      version: 1,
      name: 'Long line',
      side: 'white',
      nodes: Array.from({ length }, (_, i) => ({
        move: i === 0 ? null : moves[(i - 1) % 4],
        comment: '',
        color: '#3f3f46',
        tags: [],
        arrows: [],
        highlightedSquares: [],
        children: i + 1 < length ? [i + 1] : [],
        transpositions: [],
      })),
    };
  }

  it(`accepts a graph of ${MAX_SHARED_GRAPH_NODES} nodes`, () => {
    const result = readSharedGraph(line(MAX_SHARED_GRAPH_NODES));
    expect(result.ok).toBe(true);
  });

  it(`refuses a graph of more than ${MAX_SHARED_GRAPH_NODES} nodes as too big`, () => {
    const result = readSharedGraph(line(MAX_SHARED_GRAPH_NODES + 1));
    expect(result).toMatchObject({ ok: false, tooBig: true });
  });

  it('accepts the arrows the board draws, with no key, Shift or Ctrl held', () => {
    const { color, secondaryColor, tertiaryColor } = defaultArrowOptions;
    const data = changed((d) => {
      d.nodes[0].arrows = [color, secondaryColor, tertiaryColor].map((c) => ({ startSquare: 'e2', endSquare: 'e4', color: c }));
    });
    expect(readSharedGraph(data).ok).toBe(true);
  });

  it('accepts the highlights the board draws, with no key, Shift or Ctrl held', () => {
    const data = changed((d) => {
      d.nodes[0].highlightedSquares = [
        { square: 'a1', color: 'rgba(255, 170, 0, 0.8)' },
        { square: 'h8', color: 'rgba(76, 175, 80, 0.8)' },
        { square: 'd5', color: 'rgba(244, 67, 54, 0.8)' },
      ];
    });
    expect(readSharedGraph(data).ok).toBe(true);
  });
});

describe('prepareSharedGraph', () => {
  const example = buildExampleRepertoire(1000);
  const prepare = (nodes: RepertoireNode[], includeComments = true) =>
    prepareSharedGraph(example.repertoire, nodesMapOf(nodes), { includeComments });

  it('gives the text to send, which reads back as the graph', () => {
    const prepared = prepare(example.nodes);
    if (!prepared.ok) throw new Error(prepared.reason);

    const copy = read(JSON.parse(prepared.body));
    expect(describeGraph(copy.repertoire, copy.nodes)).toEqual(
      describeGraph(example.repertoire, example.nodes),
    );
  });

  it(`refuses a graph over ${MAX_SHARED_GRAPH_BYTES} bytes as too big`, () => {
    const long = example.nodes.map((n, i) => (i === 0 ? { ...n, comment: 'é'.repeat(MAX_SHARED_GRAPH_BYTES / 2) } : n));
    expect(prepare(long)).toMatchObject({ ok: false, tooBig: true });
    // Without its comments it fits
    expect(prepare(long, false).ok).toBe(true);
  });

  it('refuses a graph whose positions differ from what its moves give', () => {
    // A file from elsewhere could start from another position
    const otherStart = example.nodes.map((n) =>
      n.id === example.repertoire.rootNodeId ? { ...n, fen: '8/8/8/8/8/8/8/K6k w - - 0 1' } : n,
    );
    expect(prepare(otherStart)).toMatchObject({ ok: false, tooBig: false });
  });

  it('refuses a graph the server would refuse', () => {
    const odd = example.nodes.map((n, i) => (i === 1 ? { ...n, color: '#000000' as NodeColor } : n));
    expect(prepare(odd)).toMatchObject({ ok: false, tooBig: false });
  });
});
