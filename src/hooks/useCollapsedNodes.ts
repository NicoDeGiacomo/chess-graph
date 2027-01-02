import { useCallback, useEffect, useRef, useState } from 'react';
import type { RepertoireNode } from '../types/index.ts';
import { descendantIds } from '../utils/nodes.ts';

/**
 * Which nodes of the graph have their moves hidden. Collapsing a node that hides the selected one
 * selects the collapsed node instead. Every node opens again when `graphId` changes.
 */
export function useCollapsedNodes(
  graphId: string | undefined,
  nodesMap: Map<string, RepertoireNode>,
  selectedNodeId: string | null,
  selectNode: (nodeId: string) => void,
) {
  const [collapsedNodes, setCollapsedNodes] = useState<Set<string>>(new Set());

  // Adjusted during render, as React suggests for state that follows a prop
  const [prevGraphId, setPrevGraphId] = useState(graphId);
  if (graphId !== prevGraphId) {
    setPrevGraphId(graphId);
    setCollapsedNodes(new Set());
  }

  const latest = useRef({ nodesMap, selectedNodeId });
  useEffect(() => { latest.current = { nodesMap, selectedNodeId }; });

  const toggleCollapse = useCallback((nodeId: string) => {
    setCollapsedNodes((prev) => {
      const next = new Set(prev);
      if (next.has(nodeId)) {
        next.delete(nodeId);
      } else {
        next.add(nodeId);
        const { nodesMap: nodes, selectedNodeId: selected } = latest.current;
        if (selected && descendantIds(nodeId, nodes).has(selected)) selectNode(nodeId);
      }
      return next;
    });
  }, [selectNode]);

  return { collapsedNodes, toggleCollapse };
}
