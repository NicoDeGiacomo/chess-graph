import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { ContextMenuState, Repertoire, RepertoireNode } from '../types/index.ts';
import type { NodeUpdates } from '../utils/nodes.ts';
import { useRepertoire } from './useRepertoire.tsx';
import { useUndoRedo } from './useUndoRedo.tsx';

/** The changes the graph, the board and the node details can make to a graph. */
export interface GraphEditor {
  addMove: (parentId: string, move: string, fen: string) => void;
  deleteNode: (nodeId: string) => void;
  /** Changes a node's comment, color or tags, as one undo step. */
  updateNode: (nodeId: string, updates: Pick<NodeUpdates, 'comment' | 'color' | 'tags'>) => void;
  /** Saves a node's arrows and highlights, which have no undo step. */
  saveAnnotations: (nodeId: string, updates: Pick<NodeUpdates, 'arrows' | 'highlightedSquares'>) => void;
  setContextMenu: (menu: ContextMenuState | null) => void;
}

/** The graph that the graph, the board and the node details show, and what they can do to it. */
export interface GraphView {
  repertoire: Pick<Repertoire, 'name' | 'side' | 'rootNodeId'>;
  nodesMap: Map<string, RepertoireNode>;
  selectedNodeId: string | null;
  selectNode: (nodeId: string) => void;
  flipBoard: () => void;
  /** Null where the graph can't be changed, as on the page of a shared graph. */
  editor: GraphEditor | null;
}

const GraphViewContext = createContext<GraphView | null>(null);

// eslint-disable-next-line react-refresh/only-export-components
export function useGraphView(): GraphView {
  const view = useContext(GraphViewContext);
  if (!view) throw new Error('useGraphView must be used within a GraphViewProvider');
  return view;
}

/** Shows a graph that isn't the open one in the editor, such as a shared graph held in memory. */
export function GraphViewProvider({ value, children }: { value: GraphView; children: ReactNode }) {
  return <GraphViewContext value={value}>{children}</GraphViewContext>;
}

/** Shows the graph open in the editor, where every change is saved. Must be inside UndoRedoProvider. */
export function EditorGraphViewProvider({ children }: { children: ReactNode }) {
  const { state, selectNode, updateNode, flipBoardSide, setContextMenu } = useRepertoire();
  const undoable = useUndoRedo();
  const { repertoire, nodesMap, selectedNodeId } = state;

  const editor = useMemo<GraphEditor>(() => ({
    addMove: undoable.addChildNode,
    deleteNode: undoable.deleteNode,
    updateNode: undoable.updateNode,
    saveAnnotations: updateNode,
    setContextMenu,
  }), [undoable.addChildNode, undoable.deleteNode, undoable.updateNode, updateNode, setContextMenu]);

  const value = useMemo<GraphView | null>(() => repertoire && {
    repertoire,
    nodesMap,
    selectedNodeId,
    selectNode,
    flipBoard: () => flipBoardSide(repertoire.id),
    editor,
  }, [repertoire, nodesMap, selectedNodeId, selectNode, flipBoardSide, editor]);

  if (!value) return null;
  return <GraphViewContext value={value}>{children}</GraphViewContext>;
}
