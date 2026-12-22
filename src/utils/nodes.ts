import type { RepertoireNode } from '../types/index.ts';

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
