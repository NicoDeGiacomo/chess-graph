import { DEFAULT_POSITION as DEFAULT_FEN } from 'chess.js';
import type { Repertoire, RepertoireNode } from '../types/index.ts';

/**
 * Writes one graph as a single PGN game, in the PGN standard's export format.
 *
 * At each node the first move is the main line and the other moves follow it
 * as variations, in the order the node lists them.
 */
export function exportPgn(
  repertoire: Pick<Repertoire, 'name' | 'rootNodeId'>,
  nodesMap: Map<string, RepertoireNode>,
): string {
  const tags: [string, string][] = [
    ['Event', repertoire.name],
    ['Site', '?'],
    ['Date', '????.??.??'],
    ['Round', '?'],
    ['White', '?'],
    ['Black', '?'],
    ['Result', '*'],
  ];
  const root = nodesMap.get(repertoire.rootNodeId);
  if (root && root.fen !== DEFAULT_FEN) {
    // After the seven required tags, the standard puts the others in ASCII order
    tags.push(['FEN', root.fen], ['SetUp', '1']);
  }
  const tagLines = tags.map(([name, value]) => `[${name} "${tagValue(value)}"]`);

  const tokens: string[] = [];

  /**
   * Writes the moves from the node on. `numberBlack` asks for a number before
   * the first move even when Black plays it, as PGN wants at the start of a
   * variation, after a variation ends and after a comment.
   */
  function writeLine(node: RepertoireNode, numberBlack: boolean) {
    let current: RepertoireNode | undefined = node;
    let numberBlackNext = numberBlack;
    while (current) {
      const [main, ...others] = movesFrom(current, nodesMap);
      if (!main) return;

      numberBlackNext = writeMove(current.fen, main, numberBlackNext);
      for (const other of others) {
        const start = tokens.length;
        const numberBlackInside = writeMove(current.fen, other, true);
        if (other.next) writeLine(other.next, numberBlackInside);
        // On the first and last tokens, so a line never ends with '(' or starts with ')'
        tokens[start] = `(${tokens[start]}`;
        tokens[tokens.length - 1] += ')';
        numberBlackNext = true;
      }
      current = main.next;
    }
  }

  /** Writes the move and its comment. Returns whether a Black move after it needs a number. */
  function writeMove(fenBefore: string, move: OutgoingMove, numberBlack: boolean): boolean {
    tokens.push(numbered(fenBefore, move.san, numberBlack));
    return writeComment(move.comment);
  }

  /** Returns whether it wrote anything. */
  function writeComment(comment: string): boolean {
    if (!comment.trim()) return false;
    // A brace comment ends at the first closing brace, and the standard has no
    // way to escape one. An opening brace inside a comment is ordinary text.
    tokens.push(`{${comment.replaceAll('}', ')')}}`);
    return true;
  }

  if (root) {
    writeComment(root.comment);
    writeLine(root, true);
  }
  tokens.push('*');

  // An empty line ends the tags, and another ends the moves
  return [...tagLines, '', wrapMovetext(tokens), '', ''].join('\n');
}

/** A file name for the graph's PGN, without the characters Windows, macOS or Linux refuse. */
export function pgnFileName(graphName: string): string {
  const base = graphName
    // eslint-disable-next-line no-control-regex
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
    .trim()
    // Windows drops dots at the end of a name
    .replace(/\.+$/, '');
  return `${base || 'chess-graph'}.pgn`;
}

/** A tag value as the PGN standard writes it: on one line, with quotes and backslashes escaped. */
function tagValue(value: string): string {
  return value
    .replace(/\s+/g, ' ')
    .replaceAll('\\', '\\\\')
    .replaceAll('"', '\\"');
}

/** A move from a node, to one of its children or to a position it transposes to. */
interface OutgoingMove {
  san: string;
  comment: string;
  /**
   * Where the line goes on. Not set for a move that transposes: the moves
   * after it are in the line where the graph has that position.
   */
  next?: RepertoireNode;
}

/** The moves from a node: first those to its children, then those that transpose. */
function movesFrom(node: RepertoireNode, nodesMap: Map<string, RepertoireNode>): OutgoingMove[] {
  const moves: OutgoingMove[] = [];
  for (const id of node.childIds) {
    const child = nodesMap.get(id);
    if (child?.move) moves.push({ san: child.move, comment: child.comment, next: child });
  }
  for (const edge of node.transpositionEdges) {
    moves.push({ san: edge.move, comment: '' });
  }
  return moves;
}

/** The move with the number PGN puts before it, given the position it is played from. */
function numbered(fenBefore: string, san: string, numberBlack: boolean): string {
  const [, side, , , , fullmove] = fenBefore.split(' ');
  if (side === 'w') return `${fullmove}. ${san}`;
  return numberBlack ? `${fullmove}... ${san}` : san;
}

/** The standard asks for fewer than 80 characters on a line. */
const MAX_LINE_LENGTH = 79;

/**
 * Joins the tokens with spaces, and starts a new line in place of a space
 * where the line would grow too long. A comment is one token, so it is never
 * broken, and a long one makes a long line.
 */
function wrapMovetext(tokens: string[]): string {
  let text = '';
  let lineLength = 0;
  for (const token of tokens) {
    if (text) {
      const fits = lineLength + 1 + token.length <= MAX_LINE_LENGTH;
      text += fits ? ' ' : '\n';
      lineLength = fits ? lineLength + 1 : 0;
    }
    text += token;
    // A comment can hold line breaks of its own
    const lastBreak = token.lastIndexOf('\n');
    lineLength = lastBreak === -1 ? lineLength + token.length : token.length - lastBreak - 1;
  }
  return text;
}
