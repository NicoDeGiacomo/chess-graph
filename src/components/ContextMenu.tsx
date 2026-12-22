import { useCallback, useEffect, useRef, useState } from 'react';
import { useRepertoire } from '../hooks/useRepertoire.tsx';
import { useUndoRedo } from '../hooks/useUndoRedo.tsx';
import { NODE_COLORS, NODE_COLOR_LABELS, type NodeColor } from '../types/index.ts';

export function ContextMenu() {
  const { state, setContextMenu, setEditingNodeId } = useRepertoire();
  const { deleteNode, updateNode, removeTranspositionEdge } = useUndoRedo();
  const { contextMenu, nodesMap } = state;
  const menuRef = useRef<HTMLDivElement>(null);
  const prevNodeIdRef = useRef<string | null>(null);

  // Reset sub-state when context menu target changes
  const contextNodeId = contextMenu?.nodeId ?? null;
  let resetSubState = false;
  if (contextNodeId !== prevNodeIdRef.current) {
    prevNodeIdRef.current = contextNodeId;
    resetSubState = true;
  }

  const [showColors, setShowColors] = useState(false);
  const [tagInput, setTagInput] = useState<string | null>(null);
  if (resetSubState && (showColors || tagInput !== null)) {
    setShowColors(false);
    setTagInput(null);
  }

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setContextMenu(null);
      }
    }
    if (contextMenu) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => document.removeEventListener('mousedown', handleClickOutside);
    }
  }, [contextMenu, setContextMenu]);

  // Focus first menuitem when menu opens
  useEffect(() => {
    if (contextMenu && menuRef.current) {
      const firstItem = menuRef.current.querySelector<HTMLElement>('[role="menuitem"]');
      firstItem?.focus();
    }
  }, [contextMenu]);

  const handleMenuKeyDown = useCallback((e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      setContextMenu(null);
      return;
    }
    // The editor moves between graph nodes on arrow keys pressed anywhere in the page
    if (e.key.startsWith('Arrow')) e.stopPropagation();
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const items = menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]');
      if (!items || items.length === 0) return;
      const currentIndex = Array.from(items).indexOf(document.activeElement as HTMLElement);
      let nextIndex: number;
      if (e.key === 'ArrowDown') {
        nextIndex = currentIndex < items.length - 1 ? currentIndex + 1 : 0;
      } else {
        nextIndex = currentIndex > 0 ? currentIndex - 1 : items.length - 1;
      }
      items[nextIndex].focus();
    }
  }, [setContextMenu]);

  if (!contextMenu) return null;

  const node = nodesMap.get(contextMenu.nodeId);
  if (!node) return null;

  const isRoot = node.parentId === null;

  // Clamp menu position to viewport
  const x = Math.min(contextMenu.x, window.innerWidth - 200);
  const y = Math.min(contextMenu.y, window.innerHeight - 300);

  const handleColorChange = (color: NodeColor) => {
    updateNode(contextMenu.nodeId, { color });
    setContextMenu(null);
  };

  const handleAddTag = () => {
    if (tagInput === null) {
      setTagInput('');
      return;
    }
    const tag = tagInput.trim();
    if (!tag) return;
    // Removing a tag removes every copy of it, so a node keeps each tag once
    if (!node.tags.includes(tag)) {
      updateNode(contextMenu.nodeId, { tags: [...node.tags, tag] });
    }
    setContextMenu(null);
  };

  const handleRemoveTag = (tag: string) => {
    const newTags = node.tags.filter((t) => t !== tag);
    updateNode(contextMenu.nodeId, { tags: newTags });
    // The clicked button goes away with its tag, and the menu only handles keys while focus is inside it
    menuRef.current?.focus();
  };

  return (
    <div
      ref={menuRef}
      role="menu"
      tabIndex={-1}
      onKeyDown={handleMenuKeyDown}
      className="fixed z-50 bg-elevated border border-border rounded-lg shadow-xl py-1 min-w-[180px] text-sm"
      style={{ top: y, left: x }}
    >
      <button
        role="menuitem"
        tabIndex={-1}
        className="w-full text-left px-3 py-1.5 hover:bg-input text-primary"
        onClick={() => setEditingNodeId(contextMenu.nodeId)}
      >
        Edit Comment
      </button>

      {!isRoot && (
        <button
          role="menuitem"
          tabIndex={-1}
          className="w-full text-left px-3 py-1.5 hover:bg-input text-red-400"
          onClick={() => deleteNode(contextMenu.nodeId)}
        >
          Delete
        </button>
      )}

      <div className="border-t border-border my-1" />

      <div className="relative">
        <button
          role="menuitem"
          tabIndex={-1}
          className="w-full text-left px-3 py-1.5 hover:bg-input text-primary flex justify-between items-center"
          onClick={() => setShowColors(!showColors)}
        >
          Change Color
          <span className="text-muted text-xs">{showColors ? '\u25BC' : '\u25B6'}</span>
        </button>
        {showColors && (
          <div className="px-2 pb-1">
            <div className="flex gap-1 flex-wrap">
              {(Object.entries(NODE_COLORS) as [string, NodeColor][]).map(([key, color]) => (
                <button
                  key={key}
                  className="w-6 h-6 rounded border border-border hover:ring-1 hover:ring-tertiary"
                  style={{ backgroundColor: color }}
                  title={NODE_COLOR_LABELS[color]}
                  aria-label={`Set color to ${NODE_COLOR_LABELS[color]}`}
                  onClick={() => handleColorChange(color)}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="border-t border-border my-1" />

      {tagInput !== null ? (
        <div className="px-3 py-1.5 flex gap-1">
          <input
            autoFocus
            className="flex-1 bg-card border border-muted rounded px-2 py-0.5 text-xs text-primary outline-none focus:border-blue-500"
            value={tagInput}
            onChange={(e) => setTagInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleAddTag();
              if (e.key === 'Escape') setTagInput(null);
            }}
            placeholder="Tag name..."
          />
          <button
            className="text-xs text-blue-400 hover:text-blue-300"
            onClick={handleAddTag}
          >
            Add
          </button>
        </div>
      ) : (
        <button
          role="menuitem"
          tabIndex={-1}
          className="w-full text-left px-3 py-1.5 hover:bg-input text-primary"
          onClick={() => setTagInput('')}
        >
          Add Tag
        </button>
      )}

      {node.tags.length > 0 && (
        <div className="px-3 py-1 flex gap-1 flex-wrap">
          {node.tags.map((tag) => (
            <span key={tag} className="text-[10px] bg-input rounded px-1.5 py-0.5 flex items-center gap-1 text-secondary">
              {tag}
              <button
                className="text-muted hover:text-red-400"
                aria-label={`Remove tag: ${tag}`}
                onClick={() => handleRemoveTag(tag)}
              >
                x
              </button>
            </span>
          ))}
        </div>
      )}

      {node.transpositionEdges.length > 0 && (
        <>
          <div className="border-t border-border my-1" />
          {node.transpositionEdges.map((te) => (
            <button
              key={te.targetId}
              role="menuitem"
              tabIndex={-1}
              className="w-full text-left px-3 py-1.5 hover:bg-input text-yellow-400 text-xs"
              onClick={() => {
                removeTranspositionEdge(contextMenu.nodeId, te.targetId);
                setContextMenu(null);
              }}
            >
              Remove Transposition: {te.move}
            </button>
          ))}
        </>
      )}
    </div>
  );
}
