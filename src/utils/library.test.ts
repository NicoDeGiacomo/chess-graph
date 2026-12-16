import { describe, it, expect } from 'vitest';
import { copyLibrary, libraryFromExport, type Library } from './library.ts';
import { groupByFolder } from './folders.ts';
import { sortByLastEdited } from './repertoires.ts';
import type { ExportData, Folder, Repertoire, RepertoireNode } from '../types/index.ts';

const NOW = 1_000_000;

function makeFolder(name: string, sortOrder: number): Folder {
  return { id: `${name}-id`, name, sortOrder, collapsed: false, createdAt: 1, updatedAt: 1 };
}

/** A library where each graph is a starting position with one move. */
function makeLibrary(
  graphs: { name: string; updatedAt: number; folderId?: string }[],
  folders: Folder[] = [],
): Library {
  const repertoires: Repertoire[] = graphs.map(({ name, updatedAt, folderId = null }) => ({
    id: `${name}-id`, name, side: 'white', rootNodeId: `${name}-root`, folderId, createdAt: 1, updatedAt,
  }));
  const nodes = graphs.flatMap(({ name }): RepertoireNode[] => {
    const blank = { repertoireId: `${name}-id`, color: '#3f3f46' as const, tags: [], transpositionEdges: [], arrows: [], highlightedSquares: [] };
    return [
      { ...blank, id: `${name}-root`, move: null, fen: 'start', comment: name, parentId: null, childIds: [`${name}-e4`] },
      { ...blank, id: `${name}-e4`, move: 'e4', fen: 'after e4', comment: '', parentId: `${name}-root`, childIds: [] },
    ];
  });
  return { repertoires, nodes, folders };
}

const EMPTY: Library = { repertoires: [], nodes: [], folders: [] };

/** What "My Graphs" lists after adding: folder names with the names of their graphs. */
function listed(...libraries: Library[]) {
  const folders = libraries.flatMap((l) => l.folders).sort((a, b) => a.sortOrder - b.sortOrder);
  const repertoires = sortByLastEdited(libraries.flatMap((l) => l.repertoires));
  return groupByFolder(repertoires, folders).map((group) => [
    group.folder?.name ?? 'Uncategorized',
    group.repertoires.map((r) => r.name),
  ]);
}

describe('libraryFromExport', () => {
  it('fills in what older versions did not have', () => {
    const version1 = {
      version: 1,
      repertoires: [{ id: 'r', name: 'Old', side: 'white', rootNodeId: 'n', createdAt: 1, updatedAt: 2 }],
      nodes: [{
        id: 'n', repertoireId: 'r', move: null, fen: 'start', comment: 'Hi', color: '#3f3f46', tags: ['a'],
        parentId: null, childIds: [], transposesTo: 'x',
      }],
    } as unknown as ExportData;

    expect(libraryFromExport(version1)).toEqual({
      repertoires: [{
        id: 'r', name: 'Old', side: 'white', rootNodeId: 'n', folderId: null, createdAt: 1, updatedAt: 2,
      }],
      nodes: [{
        id: 'n', repertoireId: 'r', move: null, fen: 'start', comment: 'Hi', color: '#3f3f46', tags: ['a'],
        parentId: null, childIds: [], transpositionEdges: [], arrows: [], highlightedSquares: [],
      }],
      folders: [],
    });
  });

  it('keeps a current file as it is', () => {
    const library = makeLibrary(
      [{ name: 'Caro', updatedAt: 5, folderId: 'Black-id' }],
      [makeFolder('Black', 1)],
    );
    expect(libraryFromExport({ version: 3, ...library })).toEqual(library);
  });
});

describe('copyLibrary', () => {
  it('shares no ID with the file, even when the same file is added twice', () => {
    const file = makeLibrary(
      [{ name: 'Caro', updatedAt: 5, folderId: 'Black-id' }, { name: 'Dutch', updatedAt: 4 }],
      [makeFolder('Black', 1)],
    );
    const first = copyLibrary(file, EMPTY, NOW);
    const second = copyLibrary(file, first, NOW);

    const ids = [file, first, second].flatMap((l) =>
      [...l.repertoires, ...l.nodes, ...l.folders].map((item) => item.id));
    expect(ids).toHaveLength(3 * 7);
    expect(new Set(ids).size).toBe(3 * 7);
  });

  it('keeps each graph together with its own nodes', () => {
    const file = makeLibrary([{ name: 'Caro', updatedAt: 5 }, { name: 'Dutch', updatedAt: 4 }]);
    const copy = copyLibrary(file, EMPTY, NOW);

    for (const name of ['Caro', 'Dutch']) {
      const repertoire = copy.repertoires.find((r) => r.name === name)!;
      const nodes = copy.nodes.filter((n) => n.repertoireId === repertoire.id);
      const root = nodes.find((n) => n.id === repertoire.rootNodeId)!;
      expect(nodes).toHaveLength(2);
      expect(root.comment).toBe(name);
      expect(nodes.find((n) => n.id === root.childIds[0])!.move).toBe('e4');
    }
  });

  it('lists added graphs first, in the order they had', () => {
    const existing = makeLibrary([{ name: 'Mine', updatedAt: NOW }, { name: 'Mine too', updatedAt: NOW - 1 }]);
    const file = makeLibrary([
      { name: 'Oldest', updatedAt: 1 },
      { name: 'Newest', updatedAt: 3 },
      { name: 'Middle', updatedAt: 2 },
    ]);
    expect(listed(existing, copyLibrary(file, existing, NOW))).toEqual([
      ['Uncategorized', ['Newest', 'Middle', 'Oldest', 'Mine', 'Mine too']],
    ]);
  });

  it('lists added graphs first when an existing one has a date in the future', () => {
    const existing = makeLibrary([{ name: 'Mine', updatedAt: NOW + 5000 }]);
    const file = makeLibrary([{ name: 'First', updatedAt: 2 }, { name: 'Second', updatedAt: 1 }]);
    expect(listed(existing, copyLibrary(file, existing, NOW))).toEqual([
      ['Uncategorized', ['First', 'Second', 'Mine']],
    ]);
  });

  it('dates added graphs as edited now', () => {
    const file = makeLibrary([{ name: 'Caro', updatedAt: 5 }]);
    expect(copyLibrary(file, EMPTY, NOW).repertoires[0]).toMatchObject({ createdAt: NOW, updatedAt: NOW });
  });

  it('puts folders from the file after existing ones, even with the same name', () => {
    const existing = makeLibrary(
      [{ name: 'Mine', updatedAt: 9, folderId: 'White-id' }],
      [makeFolder('White', 1), makeFolder('Black', 7)],
    );
    const file = makeLibrary(
      [{ name: 'Theirs', updatedAt: 5, folderId: 'White-id' }],
      [makeFolder('Endgames', 2), makeFolder('White', 1)],
    );
    expect(listed(existing, copyLibrary(file, existing, NOW))).toEqual([
      ['White', ['Mine']],
      ['Black', []],
      ['White', ['Theirs']],
      ['Endgames', []],
      ['Uncategorized', []],
    ]);
  });

  it('leaves a graph out of any folder when its folder is not in the file', () => {
    const existing = makeLibrary([], [makeFolder('White', 1)]);
    const file = makeLibrary([{ name: 'Theirs', updatedAt: 5, folderId: 'White-id' }]);
    const copy = copyLibrary(file, existing, NOW);
    expect(copy.repertoires[0].folderId).toBeNull();
  });
});
