import { v4 as uuidv4 } from 'uuid';
import type { ExportData, Folder, Repertoire, RepertoireNode } from '../types/index.ts';
import { copyRepertoire } from './copyRepertoire.ts';
import { sortByLastEdited } from './repertoires.ts';

/** All the graphs and folders that one person has. */
export interface Library {
  repertoires: Repertoire[];
  nodes: RepertoireNode[];
  folders: Folder[];
}

/** Reads a validated export file, filling in what older versions don't have. */
export function libraryFromExport(data: ExportData): Library {
  return {
    repertoires: data.repertoires.map((r) => ({ ...r, folderId: r.folderId ?? null })),
    nodes: data.nodes.map((node) => {
      const n = { ...node } as Record<string, unknown>;
      if (!Array.isArray(n.transpositionEdges)) n.transpositionEdges = [];
      if (!Array.isArray(n.arrows)) n.arrows = [];
      if (!Array.isArray(n.highlightedSquares)) n.highlightedSquares = [];
      delete n.transposesTo;
      return n as unknown as RepertoireNode;
    }),
    folders: data.folders ?? [],
  };
}

/**
 * Copies a library under new IDs, ready to be saved next to `existing`.
 * The copies are listed before the existing graphs and after the existing
 * folders, and keep the order they had among themselves.
 */
export function copyLibrary(
  library: Library,
  existing: Pick<Library, 'repertoires' | 'folders'>,
  now: number,
): Library {
  const lastSortOrder = highest(existing.folders.map((f) => f.sortOrder));
  const newFolderIds = new Map(library.folders.map((f) => [f.id, uuidv4()]));
  const folders = [...library.folders]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((folder, i) => ({
      ...folder,
      id: newFolderIds.get(folder.id)!,
      sortOrder: lastSortOrder + 1 + i,
      createdAt: now,
      updatedAt: now,
    }));

  const nodesByRepertoire = new Map<string, RepertoireNode[]>(
    library.repertoires.map((r) => [r.id, []]),
  );
  for (const node of library.nodes) {
    nodesByRepertoire.get(node.repertoireId)?.push(node);
  }

  // Graphs are listed by last edit, so each one is dated a millisecond before
  // the previous one, and the last one still after every existing graph.
  const lastEdited = highest(existing.repertoires.map((r) => r.updatedAt));
  const newest = Math.max(now, lastEdited + library.repertoires.length);
  const copies = sortByLastEdited(library.repertoires).map((original, i) => {
    const { repertoire, nodes } = copyRepertoire(original, nodesByRepertoire.get(original.id)!);
    const folderId = (original.folderId !== null && newFolderIds.get(original.folderId)) || null;
    const date = newest - i;
    return { repertoire: { ...repertoire, folderId, createdAt: date, updatedAt: date }, nodes };
  });

  return {
    repertoires: copies.map((c) => c.repertoire),
    nodes: copies.flatMap((c) => c.nodes),
    folders,
  };
}

/** The highest of the numbers, or 0. Skips values missing from older data. */
function highest(numbers: number[]): number {
  return numbers.reduce((max, n) => (n > max ? n : max), 0);
}
