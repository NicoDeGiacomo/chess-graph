import { v4 as uuidv4 } from 'uuid';
import type { Repertoire, RepertoireNode } from '../types/index.ts';

/**
 * Copies a repertoire under new IDs, so the copy can be saved next to the
 * original. `nodes` must be the repertoire's own nodes. A link to any other
 * node is dropped, because it could lead to a node in someone's existing graph.
 */
export function copyRepertoire(
  repertoire: Repertoire,
  nodes: RepertoireNode[],
): { repertoire: Repertoire; nodes: RepertoireNode[] } {
  const repertoireId = uuidv4();
  const newIds = new Map(nodes.map((node) => [node.id, uuidv4()]));

  const rootNodeId = newIds.get(repertoire.rootNodeId);
  if (!rootNodeId) {
    throw new Error(`Repertoire "${repertoire.id}" has no starting node`);
  }

  return {
    repertoire: { ...repertoire, id: repertoireId, rootNodeId },
    nodes: nodes.map((node) => ({
      ...node,
      id: newIds.get(node.id)!,
      repertoireId,
      parentId: (node.parentId !== null && newIds.get(node.parentId)) || null,
      childIds: node.childIds.flatMap((id) => newIds.get(id) ?? []),
      transpositionEdges: node.transpositionEdges.flatMap((edge) => {
        const targetId = newIds.get(edge.targetId);
        return targetId ? [{ ...edge, targetId }] : [];
      }),
    })),
  };
}
