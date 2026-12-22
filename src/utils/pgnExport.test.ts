import { describe, it, expect } from 'vitest';
import { Chess } from 'chess.js';
import { exportPgn, pgnFileName } from './pgnExport.ts';
import { importPgn } from './pgnImport.ts';
import { positionKey } from './fen.ts';
import { buildExampleRepertoire } from '../db/exampleRepertoire.ts';
import type { Repertoire, RepertoireNode } from '../types/index.ts';
import { NODE_COLORS } from '../types/index.ts';

const DEFAULT_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const ROOT_ID = 'root';

/** A graph built by playing moves, the way the editor builds one. */
class TestGraph {
  readonly nodesMap = new Map<string, RepertoireNode>();
  readonly repertoire: Repertoire;
  private nextId = 1;

  constructor(name = 'Test Graph', rootFen = DEFAULT_FEN) {
    this.repertoire = {
      id: 'rep',
      name,
      side: 'white',
      rootNodeId: ROOT_ID,
      folderId: null,
      createdAt: 0,
      updatedAt: 0,
    };
    this.nodesMap.set(ROOT_ID, makeNode(ROOT_ID, null, rootFen, null));
  }

  /** Plays the moves from the given node, adding the ones that aren't there yet. Returns the last node's ID. */
  play(fromId: string, ...sans: string[]): string {
    let currentId = fromId;
    for (const san of sans) {
      const parent = this.nodesMap.get(currentId)!;
      const existing = parent.childIds.find((id) => this.nodesMap.get(id)!.move === san);
      if (existing) {
        currentId = existing;
        continue;
      }
      const chess = new Chess(parent.fen);
      chess.move(san);
      const id = `n${this.nextId++}`;
      this.nodesMap.set(id, makeNode(id, san, chess.fen(), currentId));
      this.nodesMap.set(currentId, { ...parent, childIds: [...parent.childIds, id] });
      currentId = id;
    }
    return currentId;
  }

  /** Adds a move from the node to a position the graph already has. */
  transpose(fromId: string, san: string, targetId: string) {
    const from = this.nodesMap.get(fromId)!;
    const target = this.nodesMap.get(targetId)!;
    const chess = new Chess(from.fen);
    chess.move(san);
    expect(positionKey(chess.fen())).toBe(positionKey(target.fen));
    this.nodesMap.set(fromId, {
      ...from,
      transpositionEdges: [...from.transpositionEdges, { targetId, move: san }],
    });
  }

  comment(id: string, comment: string) {
    this.nodesMap.set(id, { ...this.nodesMap.get(id)!, comment });
  }

  pgn(): string {
    return exportPgn(this.repertoire, this.nodesMap);
  }
}

function makeNode(id: string, move: string | null, fen: string, parentId: string | null): RepertoireNode {
  return {
    id,
    repertoireId: 'rep',
    move,
    fen,
    comment: '',
    color: NODE_COLORS.DEFAULT,
    tags: [],
    parentId,
    childIds: [],
    transpositionEdges: [],
    arrows: [],
    highlightedSquares: [],
  };
}

describe('exportPgn', () => {
  it('writes the seven required tags and no moves for a graph with only the start position', () => {
    expect(new TestGraph('Najdorf').pgn()).toBe(
      [
        '[Event "Najdorf"]',
        '[Site "?"]',
        '[Date "????.??.??"]',
        '[Round "?"]',
        '[White "?"]',
        '[Black "?"]',
        '[Result "*"]',
        '',
        '*',
        '',
        '',
      ].join('\n'),
    );
  });

  it('numbers the moves of a single line', () => {
    const graph = new TestGraph();
    graph.play(ROOT_ID, 'e4', 'e5', 'Nf3');
    expect(movetext(graph.pgn())).toBe('1. e4 e5 2. Nf3 *');
  });

  it('writes the first move of each node as the main line and the others as variations', () => {
    const graph = new TestGraph();
    graph.play(ROOT_ID, 'e4', 'e5', 'Nf3');
    graph.play(ROOT_ID, 'd4');
    graph.play(ROOT_ID, 'e4', 'c5', 'Nf3', 'd6');
    graph.play(ROOT_ID, 'e4', 'c5', 'Nc3');
    graph.play(ROOT_ID, 'e4', 'e6');
    expect(movetext(graph.pgn())).toBe(
      '1. e4 (1. d4) 1... e5 (1... c5 2. Nf3 (2. Nc3) 2... d6) (1... e6) 2. Nf3 *',
    );
  });

  it('writes each comment after its move', () => {
    const graph = new TestGraph();
    graph.comment(graph.play(ROOT_ID, 'e4'), "King's pawn");
    graph.comment(graph.play(ROOT_ID, 'e4', 'e5'), 'Open game');
    graph.play(ROOT_ID, 'e4', 'e5', 'Nf3');
    graph.comment(graph.play(ROOT_ID, 'e4', 'c5'), 'Sicilian');
    expect(movetext(graph.pgn())).toBe(
      "1. e4 {King's pawn} 1... e5 {Open game} (1... c5 {Sicilian}) 2. Nf3 *",
    );
  });

  it('turns closing braces in a comment into parentheses, since they would end the comment, and keeps opening ones', () => {
    const graph = new TestGraph();
    graph.comment(graph.play(ROOT_ID, 'e4'), 'Aim for {Nf3} then d4}');
    expect(movetext(graph.pgn())).toBe('1. e4 {Aim for {Nf3) then d4)} *');
  });

  it('leaves out comments that are only spaces', () => {
    const graph = new TestGraph();
    graph.comment(graph.play(ROOT_ID, 'e4'), '  \n ');
    graph.play(ROOT_ID, 'e4', 'e5');
    expect(movetext(graph.pgn())).toBe('1. e4 e5 *');
  });

  it("writes the start position's comment before the first move", () => {
    const graph = new TestGraph();
    graph.comment(ROOT_ID, 'A repertoire for White');
    graph.play(ROOT_ID, 'e4', 'e5');
    expect(movetext(graph.pgn())).toBe('{A repertoire for White} 1. e4 e5 *');
  });

  describe('line length', () => {
    it('wraps the moves between tokens, keeping each line under 80 characters', () => {
      const graph = new TestGraph();
      graph.play(
        ROOT_ID,
        ...'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Nb8 d4 Nbd7 c4 c6 cxb5 axb5 Nc3 Bb7 Bg5 b4 Nb1 h6 Bh4 c5 dxe5 Nxe4'.split(' '),
      );
      expect(movetext(graph.pgn())).toBe(
        [
          '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6 8. c3',
          'O-O 9. h3 Nb8 10. d4 Nbd7 11. c4 c6 12. cxb5 axb5 13. Nc3 Bb7 14. Bg5 b4',
          '15. Nb1 h6 16. Bh4 c5 17. dxe5 Nxe4 *',
        ].join('\n'),
      );
    });

    it('allows 79 characters on a line, and not 80', () => {
      const fits = new TestGraph();
      // '1. e4 ' and the braces leave 71 characters for the comment
      fits.comment(fits.play(ROOT_ID, 'e4'), 'x'.repeat(71));
      expect(movetext(fits.pgn()).split('\n')[0]).toBe(`1. e4 {${'x'.repeat(71)}}`);

      const tooLong = new TestGraph();
      tooLong.comment(tooLong.play(ROOT_ID, 'e4'), 'x'.repeat(72));
      expect(movetext(tooLong.pgn()).split('\n')[0]).toBe('1. e4');
    });

    it('moves a variation that does not fit to the next line, parenthesis included', () => {
      const graph = new TestGraph();
      const ruyLopez = 'e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6'.split(' ');
      graph.play(ROOT_ID, ...ruyLopez, 'c3', 'O-O', 'h3');
      graph.play(ROOT_ID, ...ruyLopez, 'd4');
      expect(movetext(graph.pgn())).toBe(
        [
          '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7 6. Re1 b5 7. Bb3 d6 8. c3',
          '(8. d4) 8... O-O 9. h3 *',
        ].join('\n'),
      );
    });

    it('never breaks a comment, so it reads back the same', () => {
      const graph = new TestGraph();
      const comment = 'The most popular first move. '.repeat(4).trim();
      graph.comment(graph.play(ROOT_ID, 'e4'), comment);
      graph.play(ROOT_ID, 'e4', 'e5');
      expect(movetext(graph.pgn())).toBe(`1. e4\n{${comment}}\n1... e5 *`);
    });
  });

  it('escapes quotes and backslashes in the graph name, and keeps it on one line', () => {
    const pgn = new TestGraph('The "fast" line\\2\nTabs\there').pgn();
    expect(pgn.split('\n')[0]).toBe('[Event "The \\"fast\\" line\\\\2 Tabs here"]');
  });

  it('names the start position in the tags when it is not the initial one, in the order the standard gives', () => {
    const graph = new TestGraph('From 1. e4', AFTER_E4);
    graph.play(ROOT_ID, 'c5', 'Nf3');
    expect(graph.pgn()).toBe(
      [
        '[Event "From 1. e4"]',
        '[Site "?"]',
        '[Date "????.??.??"]',
        '[Round "?"]',
        '[White "?"]',
        '[Black "?"]',
        '[Result "*"]',
        `[FEN "${AFTER_E4}"]`,
        '[SetUp "1"]',
        '',
        '1... c5 2. Nf3 *',
        '',
        '',
      ].join('\n'),
    );
  });

  describe('transpositions', () => {
    // 1. Nf3 Nc6 2. e4 e5 reaches the position after 1. e4 e5 2. Nf3 Nc6
    function graphWithTransposition() {
      const graph = new TestGraph();
      const target = graph.play(ROOT_ID, 'e4', 'e5', 'Nf3', 'Nc6', 'Bc4');
      const from = graph.play(ROOT_ID, 'Nf3', 'Nc6', 'e4');
      graph.transpose(from, 'e5', graph.nodesMap.get(target)!.parentId!);
      return { graph, from };
    }

    it('ends the line with the move that transposes, since the moves after it are in the line where the graph has that position', () => {
      const { graph } = graphWithTransposition();
      expect(movetext(graph.pgn())).toBe(
        '1. e4 (1. Nf3 Nc6 2. e4 e5) 1... e5 2. Nf3 Nc6 3. Bc4 *',
      );
    });

    it('writes moves that transpose after the moves that lead to new positions', () => {
      const { graph, from } = graphWithTransposition();
      graph.play(from, 'Nf6');
      expect(movetext(graph.pgn())).toBe(
        '1. e4 (1. Nf3 Nc6 2. e4 Nf6 (2... e5)) 1... e5 2. Nf3 Nc6 3. Bc4 *',
      );
    });
  });
});

describe('the PGN it writes', () => {
  // chess.js reads PGN with a grammar written from the standard. It throws on
  // anything else, but it checks only the main line's moves against the rules.

  it('is read by chess.js, main line and comments included, for the example repertoire', () => {
    const { repertoire, nodesMap } = exampleGraph();

    const chess = new Chess();
    chess.loadPgn(exportPgn(repertoire, nodesMap));

    expect(chess.getHeaders()).toMatchObject({ Event: '1.e4 Repertoire', Result: '*' });
    expect(chess.history()).toEqual(
      'e4 e5 Nf3 d6 d4 Bg4 dxe5 Bxf3 Qxf3 dxe5 Bc4 Qf6 Qb3'.split(' '),
    );
    const mainLineComments: string[] = [];
    for (let node = nodesMap.get(repertoire.rootNodeId); node; node = nodesMap.get(node.childIds[0])) {
      if (node.comment) mainLineComments.push(node.comment);
    }
    expect(mainLineComments.length).toBeGreaterThan(3);
    expect(chess.getComments().map((c) => c.comment)).toEqual(mainLineComments);
  });

  it('is read by chess.js for a graph with every kind of content the export writes', () => {
    // No quotes in the name: chess.js doesn't read the standard's \" escape
    const graph = new TestGraph('Sicilian: every {odd} (line) \\ [all of them]', AFTER_E4);
    graph.comment(ROOT_ID, 'After 1. e4 {the start}');
    const najdorf = 'c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be6 f3 Be7 Qd2 O-O O-O-O Nbd7 g4 b5'.split(' ');
    graph.play(ROOT_ID, ...najdorf);
    graph.comment(graph.play(ROOT_ID, 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'g6'), 'Dragon\nSharp }');
    graph.play(ROOT_ID, 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'Nc6');
    graph.play(ROOT_ID, 'c5', 'Nf3', 'Nc6', 'd4', 'cxd4', 'Nxd4');
    const fromBc4 = graph.play(ROOT_ID, 'c5', 'Nf3', 'd6', 'Bb5+', 'Bd7', 'Bxd7+', 'Qxd7');
    graph.play(ROOT_ID, 'e6');
    // 1... c5 2. Nf3 Nc6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 d6 reaches 1... c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 Nc6
    const from = graph.play(ROOT_ID, 'c5', 'Nf3', 'Nc6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3');
    graph.transpose(from, 'd6', graph.play(ROOT_ID, 'c5', 'Nf3', 'd6', 'd4', 'cxd4', 'Nxd4', 'Nf6', 'Nc3', 'Nc6'));
    graph.comment(fromBc4, 'Quiet');

    const pgn = graph.pgn();
    const chess = new Chess();
    chess.loadPgn(pgn);

    expect(chess.getHeaders()).toMatchObject({ SetUp: '1', FEN: AFTER_E4 });
    expect(chess.history()).toEqual(najdorf);
    // Every kind of token, so a mistake in any of them would have made chess.js throw
    expect(pgn).toContain('(');
    expect(pgn).toContain('{');
    expect(pgn).toContain('1...');
    expect(pgn.split('\n').length).toBeGreaterThan(12);
  });
});

describe('reading it back with importPgn', () => {
  /**
   * What PGN can carry: the moves between positions and the comment of each
   * position. The import may make the other of two moves into the same
   * position the transposition, so node IDs and edge kinds are left out.
   */
  function positionsAndMoves(rootId: string, nodesMap: Map<string, RepertoireNode>) {
    const result: Record<string, { comment: string; moves: string[] }> = {};
    const stack = [rootId];
    while (stack.length > 0) {
      const node = nodesMap.get(stack.pop()!)!;
      const key = positionKey(node.fen);
      if (result[key]) continue;
      const targets = [
        ...node.childIds.map((id) => ({ move: nodesMap.get(id)!.move!, targetId: id })),
        ...node.transpositionEdges,
      ];
      result[key] = {
        comment: node.comment,
        moves: targets.map((t) => `${t.move} → ${positionKey(nodesMap.get(t.targetId)!.fen)}`).sort(),
      };
      stack.push(...targets.map((t) => t.targetId));
    }
    return result;
  }

  function roundTrip(repertoire: Repertoire, nodesMap: Map<string, RepertoireNode>) {
    const root = nodesMap.get(repertoire.rootNodeId)!;
    const empty = new Map([[root.id, { ...root, comment: '', childIds: [], transpositionEdges: [] }]]);
    const { nodesMap: imported, stats } = importPgn(exportPgn(repertoire, nodesMap), empty, root.id, repertoire.id);
    expect(stats.errors).toEqual([]);
    expect(stats.gamesProcessed).toBe(1);
    expect(positionsAndMoves(root.id, imported)).toEqual(positionsAndMoves(root.id, nodesMap));
  }

  it('gives back the same moves, variations and comments', () => {
    const graph = new TestGraph();
    // Closing braces would come back as parentheses, as a test above shows
    graph.comment(graph.play(ROOT_ID, 'e4', 'e5', 'Nf3'), 'Develops and attacks (f7)\nSecond line');
    graph.play(ROOT_ID, 'e4', 'c5', 'Nf3', 'd6');
    graph.comment(graph.play(ROOT_ID, 'e4', 'c5', 'Nc3'), 'Closed');
    graph.play(ROOT_ID, 'd4', 'd5');
    roundTrip(graph.repertoire, graph.nodesMap);
  });

  it('gives back comments that hold opening braces, and the moves after them', () => {
    const graph = new TestGraph();
    graph.comment(ROOT_ID, 'Press { to flip the board');
    graph.comment(graph.play(ROOT_ID, 'e4'), 'Aim for {Nf3 and {{d4');
    // Just before the closing brace, in the main line and in a variation
    graph.comment(graph.play(ROOT_ID, 'e4', 'e5'), 'Open game {');
    graph.play(ROOT_ID, 'e4', 'e5', 'Nf3');
    graph.comment(graph.play(ROOT_ID, 'e4', 'c5'), 'Sicilian {');
    roundTrip(graph.repertoire, graph.nodesMap);

    // A parser we didn't write reads the same comments. It drops variations.
    const chess = new Chess();
    chess.loadPgn(graph.pgn());
    expect(chess.history()).toEqual(['e4', 'e5', 'Nf3']);
    expect(chess.getComments().map((c) => c.comment)).toEqual([
      'Press { to flip the board',
      'Aim for {Nf3 and {{d4',
      'Open game {',
    ]);
  });

  it("gives back the start position's comment", () => {
    const graph = new TestGraph();
    graph.comment(ROOT_ID, 'My answers to 1. e4');
    graph.play(ROOT_ID, 'e4', 'c5');
    roundTrip(graph.repertoire, graph.nodesMap);
  });

  it('gives back the comment of a position the import reaches by a transposition first', () => {
    // The variation 1. Nf3 Nc6 2. e4 e5 comes first in the PGN, so the import
    // makes 2... Nc6 of the main line the transposition, and its comment
    // belongs to the node the variation made.
    const graph = new TestGraph();
    const target = graph.play(ROOT_ID, 'e4', 'e5', 'Nf3', 'Nc6');
    graph.comment(target, 'Main position');
    graph.play(target, 'Bc4');
    graph.transpose(graph.play(ROOT_ID, 'Nf3', 'Nc6', 'e4'), 'e5', target);
    roundTrip(graph.repertoire, graph.nodesMap);
  });

  it('reads one game when the graph name has brackets, quotes and backslashes', () => {
    const graph = new TestGraph('Sicilian [all] "lines" C:\\repertoire');
    graph.play(ROOT_ID, 'e4', 'c5');
    roundTrip(graph.repertoire, graph.nodesMap);
  });

  it('gives back the example repertoire', () => {
    const { repertoire, nodesMap } = exampleGraph();
    roundTrip(repertoire, nodesMap);
  });
});

describe('pgnFileName', () => {
  it('names the file after the graph', () => {
    expect(pgnFileName('Najdorf Sicilian')).toBe('Najdorf Sicilian.pgn');
  });

  it('replaces characters that file systems refuse', () => {
    expect(pgnFileName('1.e4: "main" lines/sidelines?')).toBe('1.e4- -main- lines-sidelines-.pgn');
  });

  it('falls back to a generic name when nothing usable is left', () => {
    expect(pgnFileName('  ')).toBe('chess-graph.pgn');
    expect(pgnFileName('...')).toBe('chess-graph.pgn');
  });
});

/** The repertoire that new users get, with its nodes by ID. */
function exampleGraph() {
  const { repertoire, nodes } = buildExampleRepertoire(0);
  return { repertoire, nodesMap: new Map(nodes.map((n) => [n.id, n])) };
}

/** The part of a PGN game after its tags. */
function movetext(pgn: string): string {
  return pgn.split('\n\n')[1].trim();
}
