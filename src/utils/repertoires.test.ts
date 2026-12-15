import { describe, it, expect } from 'vitest';
import { sortByLastEdited } from './repertoires.ts';
import type { Repertoire } from '../types/index.ts';

function makeRep(id: string, updatedAt: number, createdAt = 0): Repertoire {
  return { id, name: id, side: 'white', rootNodeId: 'r', folderId: null, createdAt, updatedAt };
}

const ids = (reps: Repertoire[]) => reps.map((r) => r.id);

describe('sortByLastEdited', () => {
  it('puts the most recently edited repertoire first', () => {
    const reps = [makeRep('old', 1), makeRep('newest', 3), makeRep('middle', 2)];
    expect(ids(sortByLastEdited(reps))).toEqual(['newest', 'middle', 'old']);
  });

  it('breaks ties by creation time, newest first', () => {
    const reps = [makeRep('first', 5, 1), makeRep('second', 5, 2)];
    expect(ids(sortByLastEdited(reps))).toEqual(['second', 'first']);
  });

  it('does not change the input array', () => {
    const reps = [makeRep('old', 1), makeRep('new', 2)];
    sortByLastEdited(reps);
    expect(ids(reps)).toEqual(['old', 'new']);
  });
});
