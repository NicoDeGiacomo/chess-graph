import { useState, useRef } from 'react';
import { Dialog } from './Dialog.tsx';
import { useRepertoire } from '../hooks/useRepertoire.tsx';
import { useUndoRedo } from '../hooks/useUndoRedo.tsx';
import type { RepertoireNode } from '../types/index.ts';

function EditNodeForm({ node, onSave, onClose }: { node: RepertoireNode; onSave: (comment: string) => void; onClose: () => void }) {
  const [comment, setComment] = useState(node.comment);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  return (
    <Dialog
      titleId="edit-node-dialog-title"
      onClose={onClose}
      // Ctrl+Enter belongs to the text field. On a button, for example, it must not save
      onKeyDown={(e) => {
        if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && e.target === textareaRef.current) onSave(comment);
      }}
      className="rounded-lg p-4 w-[400px] max-w-[90vw] shadow-xl"
    >
      <h3 id="edit-node-dialog-title" className="text-sm font-medium text-primary mb-2">
        Edit Comment — {node.move || 'Start'}
      </h3>
      <textarea
        ref={textareaRef}
        autoFocus
        className="w-full bg-page border border-border rounded p-2 text-sm text-primary outline-none focus:border-blue-500 resize-none"
        rows={4}
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        placeholder="Add a comment about this position..."
      />
      <div className="flex justify-end gap-2 mt-3">
        <button
          className="text-sm text-tertiary hover:text-secondary px-3 py-1"
          onClick={onClose}
        >
          Cancel
        </button>
        <button
          className="text-sm bg-blue-600 hover:bg-blue-500 text-white rounded px-3 py-1"
          onClick={() => onSave(comment)}
        >
          Save
        </button>
      </div>
    </Dialog>
  );
}

export function EditNodeDialog() {
  const { state, setEditingNodeId } = useRepertoire();
  const { updateNode } = useUndoRedo();
  const { editingNodeId, nodesMap } = state;

  const node = editingNodeId ? nodesMap.get(editingNodeId) : null;
  if (!editingNodeId || !node) return null;

  return (
    <EditNodeForm
      key={editingNodeId}
      node={node}
      onSave={(comment) => {
        updateNode(editingNodeId, { comment });
        setEditingNodeId(null);
      }}
      onClose={() => setEditingNodeId(null)}
    />
  );
}
