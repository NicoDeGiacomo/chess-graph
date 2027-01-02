import { Chess } from 'chess.js';
import { v4 as uuidv4 } from 'uuid';
import type {
  BoardArrow,
  HighlightedSquare,
  NodeColor,
  Repertoire,
  RepertoireNode,
  RepertoireSide,
} from '../types/index.ts';
import { ARROW_COLORS, HIGHLIGHT_COLORS, NODE_COLORS } from '../types/index.ts';
import { positionKey } from './fen.ts';

/**
 * The format of a graph shared with a link: what the browser sends, the server stores and the
 * shared page reads. The browser and the server both use this module, so it must not touch the
 * DOM or the database.
 *
 * Positions aren't stored: replaying the moves from the standard starting position gives them
 * back. Neither are the local IDs, the folder or the dates.
 */
export interface SharedGraph {
  version: 1;
  name: string;
  side: RepertoireSide;
  /** Every position of the graph, the starting position first. */
  nodes: SharedNode[];
}

export interface SharedNode {
  /** The move that leads here, in SAN. Null for the starting position only. */
  move: string | null;
  comment: string;
  color: NodeColor;
  tags: string[];
  arrows: BoardArrow[];
  highlightedSquares: HighlightedSquare[];
  /** The index in `nodes` of each move after this one, in order. */
  children: number[];
  /** Moves from here that lead to a position found elsewhere in the graph, by its index. */
  transpositions: { move: string; target: number }[];
}

/** A shared graph that passed every check, and the position at each of its nodes. */
export interface CheckedSharedGraph {
  ok: true;
  graph: SharedGraph;
  /** The FEN of each node, in the order of `graph.nodes`. */
  fens: string[];
}

export interface SharedGraphError {
  ok: false;
  /** What is wrong. It names positions by their index, and never quotes the graph's text. */
  reason: string;
  /** Whether the graph is over the size limit, rather than malformed. */
  tooBig: boolean;
}

/** The most positions a shared graph can have. */
export const MAX_SHARED_GRAPH_NODES = 5000;

/** The most bytes a shared graph can take as JSON, as the browser sends it. */
export const MAX_SHARED_GRAPH_BYTES = 1_000_000;

const STARTING_FEN = new Chess().fen();

const NODE_COLOR_VALUES = new Set<string>(Object.values(NODE_COLORS));

/** The colors of arrows and highlights the app can save: those drawn on the board, and the example graph's. */
const ANNOTATION_COLORS = new Set<string>([
  ...Object.values(ARROW_COLORS),
  ...Object.values(HIGHLIGHT_COLORS),
  'green', 'orange', 'red', 'blue',
]);

const SQUARE = /^[a-h][1-8]$/;

/**
 * The shared form of a graph. The nodes are listed from the starting position, each before the
 * moves after it. A node that can't be reached from the start, and a transposition to a node that
 * isn't in the graph, are left out.
 */
export function toSharedGraph(
  repertoire: Pick<Repertoire, 'name' | 'side' | 'rootNodeId'>,
  nodesMap: Map<string, RepertoireNode>,
  { includeComments }: { includeComments: boolean },
): SharedGraph {
  const order = sharedOrder(repertoire.rootNodeId, nodesMap);
  const indexById = new Map(order.map((node, i) => [node.id, i]));

  return {
    version: 1,
    name: repertoire.name,
    side: repertoire.side,
    nodes: order.map((node, i) => ({
      move: i === 0 ? null : node.move,
      comment: includeComments ? node.comment : '',
      color: node.color,
      tags: [...node.tags],
      arrows: node.arrows.map(({ startSquare, endSquare, color }) => ({ startSquare, endSquare, color })),
      highlightedSquares: node.highlightedSquares.map(({ square, color }) => ({ square, color })),
      children: node.childIds.flatMap((id) => indexById.get(id) ?? []),
      transpositions: node.transpositionEdges.flatMap((te) => {
        const target = indexById.get(te.targetId);
        return target === undefined ? [] : [{ move: te.move, target }];
      }),
    })),
  };
}

/** The nodes that can be reached from the start, each before the moves after it. */
function sharedOrder(rootNodeId: string, nodesMap: Map<string, RepertoireNode>): RepertoireNode[] {
  const order: RepertoireNode[] = [];
  const stack = [rootNodeId];
  while (stack.length > 0) {
    const node = nodesMap.get(stack.pop()!);
    if (!node) continue;
    order.push(node);
    // Reversed, so the first child comes off the stack first
    for (let i = node.childIds.length - 1; i >= 0; i--) stack.push(node.childIds[i]);
  }
  return order;
}

/**
 * The text the browser sends to share a graph, or why it can't be shared. It runs the server's
 * checks, so a graph the server would refuse is never sent, and checks that the positions the
 * moves give back are the graph's own.
 */
export function prepareSharedGraph(
  repertoire: Pick<Repertoire, 'name' | 'side' | 'rootNodeId'>,
  nodesMap: Map<string, RepertoireNode>,
  options: { includeComments: boolean },
): { ok: true; body: string } | SharedGraphError {
  const body = JSON.stringify(toSharedGraph(repertoire, nodesMap, options));
  if (new TextEncoder().encode(body).length > MAX_SHARED_GRAPH_BYTES) {
    return { ok: false, reason: `The graph takes more than ${MAX_SHARED_GRAPH_BYTES} bytes`, tooBig: true };
  }

  const read = readSharedGraph(JSON.parse(body));
  if (!read.ok) return read;
  const order = sharedOrder(repertoire.rootNodeId, nodesMap);
  const moved = order.findIndex((node, i) => positionKey(node.fen) !== positionKey(read.fens[i]));
  if (moved !== -1) {
    return { ok: false, reason: `Node ${moved}'s position isn't the one its moves lead to`, tooBig: false };
  }
  return { ok: true, body };
}

/**
 * Checks data that claims to be a shared graph, as the server does before it stores one and the
 * shared page does before it shows one. On success, the graph holds only the fields of the format.
 */
export function readSharedGraph(data: unknown): CheckedSharedGraph | SharedGraphError {
  try {
    const graph = parseGraph(data);
    checkShape(graph.nodes);
    return { ok: true, graph, fens: replay(graph.nodes) };
  } catch (err) {
    if (err instanceof Refusal) return { ok: false, reason: err.message, tooBig: err.cause === TOO_BIG };
    throw err;
  }
}

/** Thrown while reading a graph, with the reason it is refused. */
class Refusal extends Error {}

/** The cause of a Refusal for a graph over the size limit. */
const TOO_BIG = Symbol('too big');

type Fields = Record<string, unknown>;

function parseGraph(data: unknown): SharedGraph {
  const d = asObject(data, 'The graph');
  if (d.version !== 1) throw new Refusal('The graph has an unknown format version');
  if (d.side !== 'white' && d.side !== 'black') throw new Refusal('The graph\'s side must be "white" or "black"');
  const nodes = asList(d.nodes, 'The graph\'s nodes');
  if (nodes.length === 0) throw new Refusal('The graph has no starting position');
  if (nodes.length > MAX_SHARED_GRAPH_NODES) {
    throw new Refusal(`The graph has more than ${MAX_SHARED_GRAPH_NODES} positions`, { cause: TOO_BIG });
  }
  return {
    version: 1,
    name: asText(d.name, 'The graph\'s name'),
    side: d.side,
    nodes: nodes.map((node, i) => parseNode(node, i)),
  };
}

function parseNode(data: unknown, index: number): SharedNode {
  const at = `Node ${index}`;
  const n = asObject(data, at);
  let move: string | null;
  if (index === 0) {
    if (n.move !== null) throw new Refusal('The starting position can\'t have a move');
    move = null;
  } else {
    move = asText(n.move, `${at}'s move`);
  }
  return {
    move,
    comment: asText(n.comment, `${at}'s comment`),
    color: asNodeColor(n.color, `${at}'s color`),
    tags: asList(n.tags, `${at}'s tags`).map((tag) => asText(tag, `A tag of ${at}`)),
    arrows: asList(n.arrows, `${at}'s arrows`).map((value) => {
      const arrow = asObject(value, `An arrow of ${at}`);
      return {
        startSquare: asSquare(arrow.startSquare, `An arrow of ${at}`),
        endSquare: asSquare(arrow.endSquare, `An arrow of ${at}`),
        color: asAnnotationColor(arrow.color, `An arrow of ${at}`),
      };
    }),
    highlightedSquares: asList(n.highlightedSquares, `${at}'s highlights`).map((value) => {
      const highlight = asObject(value, `A highlight of ${at}`);
      return {
        square: asSquare(highlight.square, `A highlight of ${at}`),
        color: asAnnotationColor(highlight.color, `A highlight of ${at}`),
      };
    }),
    children: asList(n.children, `${at}'s children`).map((child) => asIndex(child, `A child of ${at}`)),
    transpositions: asList(n.transpositions, `${at}'s transpositions`).map((value) => {
      const transposition = asObject(value, `A transposition of ${at}`);
      return {
        move: asText(transposition.move, `A transposition of ${at}`),
        target: asIndex(transposition.target, `A transposition of ${at}`),
      };
    }),
  };
}

/**
 * Checks that the nodes form one tree from the starting position: each other node is the child
 * of exactly one node, and can be reached from the start. A transposition can lead to any node.
 */
function checkShape(nodes: SharedNode[]) {
  const hasParent = new Array<boolean>(nodes.length).fill(false);
  nodes.forEach((node, i) => {
    for (const child of node.children) {
      if (child <= 0 || child >= nodes.length) throw new Refusal(`Node ${i} has a child that isn't in the graph`);
      if (hasParent[child]) throw new Refusal(`Node ${child} has more than one parent`);
      hasParent[child] = true;
    }
    for (const { target } of node.transpositions) {
      if (target < 0 || target >= nodes.length) throw new Refusal(`Node ${i} has a transposition to a node that isn't in the graph`);
    }
  });

  // With one parent each, a node that can't be reached is in a loop or below one
  let reached = 0;
  const stack = [0];
  while (stack.length > 0) {
    reached++;
    stack.push(...nodes[stack.pop()!].children);
  }
  if (reached !== nodes.length) throw new Refusal('Some nodes can\'t be reached from the starting position');
}

/**
 * Plays every move from the standard starting position and returns the FEN of each node. Each
 * move must be legal and written as chess.js writes it, which is how the app saves moves. A
 * transposition must lead to its target's position.
 */
function replay(nodes: SharedNode[]): string[] {
  const chess = new Chess();
  const play = (fen: string, move: string): string | null => {
    chess.load(fen);
    try {
      return chess.move(move, { strict: true }).san === move ? chess.fen() : null;
    } catch {
      return null;
    }
  };

  const fens: string[] = new Array(nodes.length);
  fens[0] = STARTING_FEN;
  const stack = [0];
  while (stack.length > 0) {
    const index = stack.pop()!;
    for (const child of nodes[index].children) {
      const fen = play(fens[index], nodes[child].move!);
      if (fen === null) throw new Refusal(`Node ${child} has a move that isn't legal`);
      fens[child] = fen;
      stack.push(child);
    }
  }

  nodes.forEach((node, i) => {
    for (const { move, target } of node.transpositions) {
      const fen = play(fens[i], move);
      if (fen === null) throw new Refusal(`Node ${i} has a transposition with a move that isn't legal`);
      if (positionKey(fen) !== positionKey(fens[target])) {
        throw new Refusal(`Node ${i} has a transposition that doesn't lead to its target's position`);
      }
    }
  });
  return fens;
}

function asObject(value: unknown, what: string): Fields {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Refusal(`${what} must be an object`);
  }
  return value as Fields;
}

function asList(value: unknown, what: string): unknown[] {
  if (!Array.isArray(value)) throw new Refusal(`${what} must be a list`);
  return value;
}

function asText(value: unknown, what: string): string {
  if (typeof value !== 'string') throw new Refusal(`${what} must be text`);
  return value;
}

function asSquare(value: unknown, what: string): string {
  const square = asText(value, what);
  if (!SQUARE.test(square)) throw new Refusal(`${what} has a square that isn't on the board`);
  return square;
}

function asNodeColor(value: unknown, what: string): NodeColor {
  const color = asText(value, what);
  if (!NODE_COLOR_VALUES.has(color)) throw new Refusal(`${what} isn't one of the app's colors`);
  return color as NodeColor;
}

function asAnnotationColor(value: unknown, what: string): string {
  const color = asText(value, what);
  if (!ANNOTATION_COLORS.has(color)) throw new Refusal(`${what} has a color that isn't one of the app's`);
  return color;
}

function asIndex(value: unknown, what: string): number {
  if (!Number.isInteger(value)) throw new Refusal(`${what} must be a node's index`);
  return value as number;
}

/** A graph and its nodes, under new IDs, from a shared graph that passed the checks. */
export function repertoireFromSharedGraph({ graph, fens }: Pick<CheckedSharedGraph, 'graph' | 'fens'>): {
  repertoire: Repertoire;
  nodes: RepertoireNode[];
} {
  const repertoireId = uuidv4();
  const ids = graph.nodes.map(() => uuidv4());
  const parents = new Map<number, number>();
  graph.nodes.forEach((node, i) => node.children.forEach((child) => parents.set(child, i)));

  const nodes = graph.nodes.map((node, i): RepertoireNode => {
    const parent = parents.get(i);
    return {
      id: ids[i],
      repertoireId,
      move: node.move,
      fen: fens[i],
      comment: node.comment,
      color: node.color,
      tags: node.tags,
      parentId: parent === undefined ? null : ids[parent],
      childIds: node.children.map((child) => ids[child]),
      transpositionEdges: node.transpositions.map((t) => ({ targetId: ids[t.target], move: t.move })),
      arrows: node.arrows,
      highlightedSquares: node.highlightedSquares,
    };
  });

  return {
    repertoire: {
      id: repertoireId,
      name: graph.name,
      side: graph.side,
      rootNodeId: ids[0],
      folderId: null,
      createdAt: 0,
      updatedAt: 0,
    },
    nodes,
  };
}
