import { useEffect } from 'react';

/**
 * Backspace or Delete deletes the selected node and the moves after it, as Delete in the node's
 * menu does. Text fields and menus keep the keys for themselves. With no `deleteNode`, as where the
 * graph can't be changed, the keys do what the browser does with them.
 */
export function useDeleteKey(selectedNodeId: string | null, deleteNode: ((nodeId: string) => void) | null) {
  useEffect(() => {
    if (!deleteNode) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key !== 'Backspace' && e.key !== 'Delete') return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
      // A key held down deletes one node, and not the whole line back to the start
      if (e.repeat) return;
      if (!selectedNodeId || keepsKey(e.target)) return;
      e.preventDefault();
      deleteNode(selectedNodeId);
    };

    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [selectedNodeId, deleteNode]);
}

function keepsKey(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  // A menu can be for a node other than the selected one
  return target.isContentEditable || target.closest('input, textarea, select, [role="menu"]') !== null;
}
