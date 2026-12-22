// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { UndoRedoProvider, useUndoRedo } from './useUndoRedo.tsx';
import type { ReactNode } from 'react';
import type { RepertoireNode } from '../types/index.ts';
import { NODE_COLORS } from '../types/index.ts';

// Mock useRepertoire
const mockState = {
  repertoire: { id: 'rep-1', name: 'Test', side: 'white' as const, rootNodeId: 'root', createdAt: 0, updatedAt: 0 },
  nodesMap: new Map<string, RepertoireNode>(),
  selectedNodeId: 'root',
  contextMenu: null,
  repertoireList: [],
  isLoading: false,
  editingNodeId: null,
};

const mockAddChildNode = vi.fn();
const mockDeleteNode = vi.fn();
const mockClearGraph = vi.fn();
const mockUpdateNode = vi.fn();
const mockRemoveTranspositionEdge = vi.fn();
const mockReplaceNodesMap = vi.fn();
const mockSelectNode = vi.fn();

vi.mock('./useRepertoire.tsx', () => ({
  useRepertoire: () => ({
    state: mockState,
    addChildNode: mockAddChildNode,
    deleteNode: mockDeleteNode,
    clearGraph: mockClearGraph,
    updateNode: mockUpdateNode,
    removeTranspositionEdge: mockRemoveTranspositionEdge,
    replaceNodesMap: mockReplaceNodesMap,
    selectNode: mockSelectNode,
  }),
}));

function makeNode(id: string, parentId: string | null = null): RepertoireNode {
  return {
    id,
    repertoireId: 'rep-1',
    move: id === 'root' ? null : 'e4',
    fen: 'test-fen',
    comment: '',
    color: NODE_COLORS.DEFAULT,
    tags: [],
    parentId,
    childIds: [],
    transpositionEdges: [],
    arrows: [],
    highlightedSquares: [],
  };
}

/** Puts a node in the graph, as a child of `parentId` reached by `move`. */
function addToGraph(id: string, parentId: string, move: string) {
  const parent = mockState.nodesMap.get(parentId)!;
  mockState.nodesMap.set(parentId, { ...parent, childIds: [...parent.childIds, id] });
  mockState.nodesMap.set(id, { ...makeNode(id, parentId), move });
}

function wrapper({ children }: { children: ReactNode }) {
  return <UndoRedoProvider>{children}</UndoRedoProvider>;
}

describe('useUndoRedo', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const root = makeNode('root');
    mockState.nodesMap = new Map([['root', root]]);
    mockState.selectedNodeId = 'root';
  });

  it('throws when used outside provider', () => {
    expect(() => {
      renderHook(() => useUndoRedo());
    }).toThrow('useUndoRedo must be used within UndoRedoProvider');
  });

  it('starts with canUndo and canRedo as false', () => {
    const { result } = renderHook(() => useUndoRedo(), { wrapper });
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(false);
  });

  it('canUndo becomes true after a wrapped mutation', async () => {
    const { result } = renderHook(() => useUndoRedo(), { wrapper });

    await act(async () => {
      await result.current.addChildNode('root', 'e4', 'fen-after-e4');
    });

    expect(result.current.canUndo).toBe(true);
    expect(mockAddChildNode).toHaveBeenCalledWith('root', 'e4', 'fen-after-e4');
  });

  it('undo calls replaceNodesMap with previous snapshot', async () => {
    const { result } = renderHook(() => useUndoRedo(), { wrapper });

    // Perform a mutation
    await act(async () => {
      await result.current.addChildNode('root', 'e4', 'fen-after-e4');
    });

    // Undo
    act(() => {
      result.current.undo();
    });

    expect(mockReplaceNodesMap).toHaveBeenCalledTimes(1);
    // The snapshot should be the nodesMap before the mutation
    const calledWith = mockReplaceNodesMap.mock.calls[0][0];
    expect(calledWith).toBeInstanceOf(Map);
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(true);
  });

  it('redo calls replaceNodesMap after undo', async () => {
    const { result } = renderHook(() => useUndoRedo(), { wrapper });

    await act(async () => {
      await result.current.addChildNode('root', 'e4', 'fen');
    });

    act(() => {
      result.current.undo();
    });

    act(() => {
      result.current.redo();
    });

    expect(mockReplaceNodesMap).toHaveBeenCalledTimes(2);
    expect(result.current.canUndo).toBe(true);
    expect(result.current.canRedo).toBe(false);
  });

  it('new mutation clears redo stack', async () => {
    const { result } = renderHook(() => useUndoRedo(), { wrapper });

    await act(async () => {
      await result.current.addChildNode('root', 'e4', 'fen');
    });

    act(() => {
      result.current.undo();
    });

    expect(result.current.canRedo).toBe(true);

    // New mutation should clear redo
    await act(async () => {
      await result.current.addChildNode('root', 'd4', 'fen2');
    });

    expect(result.current.canRedo).toBe(false);
  });

  it('undo selects root node', async () => {
    const { result } = renderHook(() => useUndoRedo(), { wrapper });

    await act(async () => {
      await result.current.addChildNode('root', 'e4', 'fen');
    });

    act(() => {
      result.current.undo();
    });

    expect(mockSelectNode).toHaveBeenCalledWith('root');
  });

  it('wraps deleteNode with snapshot', async () => {
    addToGraph('node-1', 'root', 'e4');
    const { result } = renderHook(() => useUndoRedo(), { wrapper });

    await act(async () => {
      await result.current.deleteNode('node-1');
    });

    expect(mockDeleteNode).toHaveBeenCalledWith('node-1');
    expect(result.current.canUndo).toBe(true);
  });

  it('wraps clearGraph with snapshot', async () => {
    addToGraph('node-1', 'root', 'e4');
    const { result } = renderHook(() => useUndoRedo(), { wrapper });

    await act(async () => {
      await result.current.clearGraph();
    });

    expect(mockClearGraph).toHaveBeenCalled();
    expect(result.current.canUndo).toBe(true);
  });

  it('wraps updateNode with snapshot', async () => {
    const { result } = renderHook(() => useUndoRedo(), { wrapper });

    await act(async () => {
      await result.current.updateNode('root', { comment: 'test' });
    });

    expect(mockUpdateNode).toHaveBeenCalledWith('root', { comment: 'test' });
    expect(result.current.canUndo).toBe(true);
  });

  describe('keyboard shortcuts', () => {
    /** Presses the key the way the browser reports it, with the given modifiers. */
    function press(key: string, modifiers: KeyboardEventInit = {}) {
      act(() => {
        document.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...modifiers }));
      });
    }

    /** Makes one change and undoes it, so both undo and redo have something to do. */
    async function changeAndUndo(result: { current: ReturnType<typeof useUndoRedo> }) {
      await act(async () => {
        await result.current.addChildNode('root', 'e4', 'fen');
      });
      act(() => {
        result.current.undo();
      });
    }

    it('redoes on Ctrl+Shift+Z when Shift makes the browser report a capital Z, as on Windows and Linux', async () => {
      const { result } = renderHook(() => useUndoRedo(), { wrapper });
      await changeAndUndo(result);

      press('Z', { ctrlKey: true, shiftKey: true });

      expect(result.current.canRedo).toBe(false);
      expect(result.current.canUndo).toBe(true);
    });

    it('undoes on Ctrl+Z with Caps Lock on, when the browser reports a capital Z without Shift', async () => {
      const { result } = renderHook(() => useUndoRedo(), { wrapper });
      await act(async () => {
        await result.current.addChildNode('root', 'e4', 'fen');
      });

      press('Z', { ctrlKey: true });

      expect(result.current.canUndo).toBe(false);
      expect(result.current.canRedo).toBe(true);
    });

    it('redoes on Ctrl+Y with Caps Lock on', async () => {
      const { result } = renderHook(() => useUndoRedo(), { wrapper });
      await changeAndUndo(result);

      press('Y', { ctrlKey: true });

      expect(result.current.canRedo).toBe(false);
      expect(result.current.canUndo).toBe(true);
    });

    it('leaves Ctrl+Shift+Y to the browser, which opens Downloads in Firefox', async () => {
      const { result } = renderHook(() => useUndoRedo(), { wrapper });
      await changeAndUndo(result);
      const event = new KeyboardEvent('keydown', { key: 'Y', ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true });

      act(() => {
        document.dispatchEvent(event);
      });

      expect(result.current.canRedo).toBe(true);
      expect(event.defaultPrevented).toBe(false);
    });
  });

  it('wraps removeTranspositionEdge with snapshot', async () => {
    addToGraph('node-1', 'root', 'e4');
    addToGraph('target-1', 'root', 'd4');
    const node = mockState.nodesMap.get('node-1')!;
    mockState.nodesMap.set('node-1', { ...node, transpositionEdges: [{ targetId: 'target-1', move: 'd4' }] });
    const { result } = renderHook(() => useUndoRedo(), { wrapper });

    await act(async () => {
      await result.current.removeTranspositionEdge('node-1', 'target-1');
    });

    expect(mockRemoveTranspositionEdge).toHaveBeenCalledWith('node-1', 'target-1');
    expect(result.current.canUndo).toBe(true);
  });

  // Ctrl+Z on such a step would seem to do nothing
  describe('changes that leave the graph as it was', () => {
    it('adds no undo step for a move the graph already has, which only goes to its node', async () => {
      addToGraph('e4', 'root', 'e4');
      const { result } = renderHook(() => useUndoRedo(), { wrapper });

      await act(async () => {
        await result.current.addChildNode('root', 'e4', 'fen');
      });

      expect(mockAddChildNode).toHaveBeenCalledWith('root', 'e4', 'fen');
      expect(result.current.canUndo).toBe(false);
    });

    it('adds no undo step for a move that already goes to a transposition', async () => {
      addToGraph('e4', 'root', 'e4');
      const root = mockState.nodesMap.get('root')!;
      mockState.nodesMap.set('root', { ...root, transpositionEdges: [{ targetId: 'e4', move: 'Nf3' }] });
      const { result } = renderHook(() => useUndoRedo(), { wrapper });

      await act(async () => {
        await result.current.addChildNode('root', 'Nf3', 'fen');
      });

      expect(result.current.canUndo).toBe(false);
    });

    it('keeps the undone change for redo when a move only goes to its node', async () => {
      addToGraph('d4', 'root', 'd4');
      const { result } = renderHook(() => useUndoRedo(), { wrapper });
      await act(async () => {
        await result.current.addChildNode('root', 'e4', 'fen');
      });
      act(() => {
        result.current.undo();
      });

      await act(async () => {
        await result.current.addChildNode('root', 'd4', 'fen');
      });

      expect(result.current.canRedo).toBe(true);
    });

    it('adds no undo step for a comment saved unchanged or a node given the color it has', async () => {
      addToGraph('e4', 'root', 'e4');
      const node = mockState.nodesMap.get('e4')!;
      mockState.nodesMap.set('e4', { ...node, comment: 'Main line', color: NODE_COLORS.GREEN, tags: ['sharp'] });
      const { result } = renderHook(() => useUndoRedo(), { wrapper });

      await act(async () => {
        await result.current.updateNode('e4', { comment: 'Main line' });
        await result.current.updateNode('e4', { color: NODE_COLORS.GREEN });
        await result.current.updateNode('e4', { tags: ['sharp'] });
      });

      expect(mockUpdateNode).toHaveBeenCalledTimes(3);
      expect(result.current.canUndo).toBe(false);
    });

    it('adds no undo step for deleting the root, which cannot be deleted', async () => {
      const { result } = renderHook(() => useUndoRedo(), { wrapper });

      await act(async () => {
        await result.current.deleteNode('root');
      });

      expect(result.current.canUndo).toBe(false);
    });

    it('adds no undo step for clearing a graph that has only its root', async () => {
      const { result } = renderHook(() => useUndoRedo(), { wrapper });

      await act(async () => {
        await result.current.clearGraph();
      });

      expect(result.current.canUndo).toBe(false);
    });

    it('adds no undo step for removing a transposition the node does not have', async () => {
      addToGraph('e4', 'root', 'e4');
      const { result } = renderHook(() => useUndoRedo(), { wrapper });

      await act(async () => {
        await result.current.removeTranspositionEdge('e4', 'root');
      });

      expect(result.current.canUndo).toBe(false);
    });
  });
});
