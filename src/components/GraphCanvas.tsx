import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  ReactFlow,
  useNodesState,
  useEdgesState,
  MiniMap,
  Background,
  Controls,
  type NodeTypes,
  type EdgeTypes,
  type NodeMouseHandler,
  type OnNodeDrag,
  useReactFlow,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { MoveNode, CollapseProvider } from './MoveNode.tsx';
import { TranspositionEdge } from './TranspositionEdge.tsx';
import { useGraphView } from '../hooks/useGraphView.tsx';
import { useDeleteKey } from '../hooks/useDeleteKey.ts';
import { useTheme } from '../hooks/useTheme.tsx';
import { computeLayout } from '../hooks/useGraphLayout.ts';
import { resolveNodeColor } from '../utils/themeColor.ts';
import { descendantIds } from '../utils/nodes.ts';

const nodeTypes: NodeTypes = { move: MoveNode };
const edgeTypes: EdgeTypes = { transposition: TranspositionEdge };


interface GraphCanvasProps {
  collapsedNodes: Set<string>;
  toggleCollapse: (nodeId: string) => void;
  nodePositionsRef?: React.RefObject<Map<string, { x: number; y: number }>>;
}

export function GraphCanvas({ collapsedNodes, toggleCollapse, nodePositionsRef }: GraphCanvasProps) {
  const { repertoire, nodesMap, selectedNodeId, selectNode, editor } = useGraphView();
  useDeleteKey(selectedNodeId, editor?.deleteNode ?? null);
  const { theme } = useTheme();
  const reactFlowInstance = useReactFlow();
  const prevNodeCount = useRef(0);
  const draggedPositions = useRef(new Map<string, { x: number; y: number }>());
  const [interactive, setInteractive] = useState(false);

  const { rootNodeId, name } = repertoire;
  const layout = useMemo(() => computeLayout(nodesMap, rootNodeId, name), [nodesMap, rootNodeId, name]);

  // Filter out collapsed descendants and enrich node data
  const { visibleNodes, visibleEdges } = useMemo(() => {
    // Collect all hidden node IDs (descendants of collapsed nodes)
    const hiddenIds = new Set<string>();
    const collapsedCounts = new Map<string, number>();

    for (const collapsedId of collapsedNodes) {
      // Skip collapsed IDs that no longer exist in the map
      if (!nodesMap.has(collapsedId)) continue;
      const descendants = descendantIds(collapsedId, nodesMap);
      collapsedCounts.set(collapsedId, descendants.size);
      for (const id of descendants) {
        hiddenIds.add(id);
      }
    }

    const filteredNodes = layout.nodes
      .filter((node) => !hiddenIds.has(node.id))
      .map((node) => {
        const repoNode = nodesMap.get(node.id);
        const hasChildren = (repoNode?.childIds.length ?? 0) > 0 || (repoNode?.transpositionEdges.length ?? 0) > 0;
        const isCollapsed = collapsedNodes.has(node.id);
        const hiddenCount = collapsedCounts.get(node.id) ?? 0;

        return {
          ...node,
          data: {
            ...node.data,
            hasChildren,
            isCollapsed,
            hiddenCount,
          },
        };
      });

    const filteredEdges = layout.edges.filter(
      (edge) => !hiddenIds.has(edge.source) && !hiddenIds.has(edge.target),
    );

    return { visibleNodes: filteredNodes, visibleEdges: filteredEdges };
  }, [layout, collapsedNodes, nodesMap]);

  const [nodes, setNodes, onNodesChange] = useNodesState(visibleNodes);
  const [edges, setEdges] = useEdgesState(visibleEdges);

  useEffect(() => {
    const layoutIds = new Set(visibleNodes.map((n) => n.id));
    for (const id of draggedPositions.current.keys()) {
      if (!layoutIds.has(id)) draggedPositions.current.delete(id);
    }

    // Populate node positions for arrow key navigation (y-sorted siblings)
    if (nodePositionsRef?.current) {
      nodePositionsRef.current.clear();
      for (const node of visibleNodes) {
        const dragged = draggedPositions.current.get(node.id);
        nodePositionsRef.current.set(node.id, dragged ?? node.position);
      }
    }

    setNodes(
      visibleNodes.map((node) => {
        const dragged = draggedPositions.current.get(node.id);
        return dragged ? { ...node, position: dragged } : node;
      }),
    );
    setEdges(visibleEdges);
  }, [visibleNodes, visibleEdges, setNodes, setEdges, nodePositionsRef]);

  useEffect(() => {
    setNodes((prev) =>
      prev.map((node) => ({
        ...node,
        data: { ...node.data, isSelected: node.id === selectedNodeId },
      }))
    );
  }, [selectedNodeId, setNodes]);

  // Fit view when visible node count changes (add/delete/collapse)
  useEffect(() => {
    if (visibleNodes.length > 0 && visibleNodes.length !== prevNodeCount.current) {
      prevNodeCount.current = visibleNodes.length;
      const timer = setTimeout(() => {
        reactFlowInstance.fitView({ padding: 0.2, duration: 300 });
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [visibleNodes.length, reactFlowInstance]);

  const onNodeDragStop: OnNodeDrag = useCallback((_event, node) => {
    draggedPositions.current.set(node.id, node.position);
    nodePositionsRef?.current?.set(node.id, node.position);
  }, [nodePositionsRef]);

  const onNodeClick: NodeMouseHandler = useCallback((_event, node) => {
    selectNode(node.id);
  }, [selectNode]);

  // A graph that can't be changed has no menu, and the browser's own shows instead
  const setContextMenu = editor?.setContextMenu;
  const onNodeContextMenu: NodeMouseHandler | undefined = useMemo(() => setContextMenu && ((event, node) => {
    event.preventDefault();
    setContextMenu({
      nodeId: node.id,
      x: event.clientX,
      y: event.clientY,
    });
  }), [setContextMenu]);

  const onPaneClick = useCallback(() => {
    setContextMenu?.(null);
  }, [setContextMenu]);

  return (
    <CollapseProvider onToggle={toggleCollapse}>
      <div className="flex-1 h-full">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onNodeDragStop={onNodeDragStop}
          onNodeClick={onNodeClick}
          onNodeContextMenu={onNodeContextMenu}
          onPaneClick={onPaneClick}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          nodesDraggable={interactive}
          elementsSelectable={interactive}
          nodesConnectable={false}
          // React Flow's own Backspace takes the nodes selected in this view out of the view only, and
          // not out of the graph. useDeleteKey deletes the selected node instead
          deleteKeyCode={null}
          colorMode={theme}
          fitView
          minZoom={0.1}
          maxZoom={2}
          proOptions={{ hideAttribution: true }}
        >
          <MiniMap
            nodeColor={(node) => {
              const color = node.data?.color as string | undefined;
              return resolveNodeColor(color || '#3f3f46');
            }}
            maskColor="var(--color-minimap-mask)"
            style={{
              backgroundColor: 'var(--color-minimap-bg)',
              border: '1px solid var(--color-minimap-border)',
            }}
          />
          <Background color="var(--color-graph-bg-dot)" gap={20} />
          <Controls
            className="!bg-elevated !border-border !shadow-lg [&>button]:!bg-elevated [&>button]:!border-border [&>button]:!fill-tertiary [&>button:hover]:!bg-input"
            onInteractiveChange={() => setInteractive((prev) => !prev)}
          />
        </ReactFlow>
      </div>
    </CollapseProvider>
  );
}
