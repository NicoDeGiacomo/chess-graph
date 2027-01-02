import { db } from '../db/index.ts';
import type { Repertoire, RepertoireNode, SharedLink } from '../types/index.ts';
import { prepareSharedGraph } from './sharedGraph.ts';
import { ShareRequestError, createSharedGraph, deleteSharedGraph } from './shareApi.ts';

/**
 * Uploads a copy of the graph and keeps its link, with the key that deletes it, in this browser.
 * Throws a ShareRequestError when the graph can't be shared or the server refuses it.
 */
export async function shareGraph(
  repertoire: Repertoire,
  nodesMap: Map<string, RepertoireNode>,
  { includeComments }: { includeComments: boolean },
): Promise<SharedLink> {
  const prepared = prepareSharedGraph(repertoire, nodesMap, { includeComments });
  if (!prepared.ok) {
    console.error('This graph cannot be shared:', prepared.reason);
    throw new ShareRequestError(prepared.tooBig ? 'too-big' : 'invalid');
  }

  const { id, deleteKey } = await createSharedGraph(prepared.body);
  const link: SharedLink = { id, deleteKey, repertoireId: repertoire.id, createdAt: Date.now(), includesComments: includeComments };
  try {
    await db.sharedLinks.put(link);
  } catch (err) {
    // Without its key, nobody but the site's owner could delete the copy, so take it back
    await deleteSharedGraph(id, deleteKey).catch(console.error);
    throw err;
  }
  return link;
}

/** Deletes the shared graph, then forgets its link. */
export async function deleteLink({ id, deleteKey }: Pick<SharedLink, 'id' | 'deleteKey'>): Promise<void> {
  await deleteSharedGraph(id, deleteKey);
  await db.sharedLinks.delete(id);
}
