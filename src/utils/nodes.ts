import type { RepertoireNode } from '../types/index.ts';

/** The values of a node that its menu, its details and the board can change. */
export type NodeUpdates = Partial<Pick<RepertoireNode, 'comment' | 'color' | 'tags' | 'arrows' | 'highlightedSquares'>>;

/**
 * The node that `move` played from `parent` already leads to, through a child or a transposition.
 * Undefined when the graph doesn't have the move yet.
 */
export function findMoveTarget(
  parent: RepertoireNode,
  move: string,
  nodesMap: Map<string, RepertoireNode>,
): string | undefined {
  const childId = parent.childIds.find((id) => nodesMap.get(id)?.move === move);
  return childId ?? parent.transpositionEdges.find((te) => te.move === move)?.targetId;
}

/** Whether `updates` would give `node` a value it doesn't have already. */
export function changesNode(node: RepertoireNode, updates: NodeUpdates): boolean {
  // The values are text, or lists of text or of small objects. The same object with its keys in
  // another order counts as a change, which only costs one save more.
  return (Object.keys(updates) as (keyof NodeUpdates)[]).some(
    (field) => JSON.stringify(updates[field]) !== JSON.stringify(node[field]),
  );
}
