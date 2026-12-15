import type { Repertoire } from '../types/index.ts';

/** Most recently edited first. Ties go to the one created last. */
export function sortByLastEdited(repertoires: Repertoire[]): Repertoire[] {
  return [...repertoires].sort(
    (a, b) => b.updatedAt - a.updatedAt || b.createdAt - a.createdAt,
  );
}
