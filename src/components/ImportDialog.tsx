import { useState, useEffect, useLayoutEffect, useCallback } from 'react';
import { liveQuery } from 'dexie';
import { db } from '../db/index.ts';

interface LibrarySize {
  graphs: number;
  folders: number;
}

interface ImportDialogProps {
  /** What the chosen file holds. */
  incoming: LibrarySize;
  onAdd: () => Promise<void>;
  onReplace: () => Promise<void>;
  onClose: () => void;
}

function describeSize({ graphs, folders }: LibrarySize): string {
  return `${graphs} ${graphs === 1 ? 'graph' : 'graphs'} and ${folders} ${folders === 1 ? 'folder' : 'folders'}`;
}

/** Asks whether an import file should be added to the person's graphs or replace them. */
export function ImportDialog({ incoming, onAdd, onReplace, onClose }: ImportDialogProps) {
  // Once saving starts it can't be cancelled, and a second click must not add everything twice
  const [saving, setSaving] = useState(false);

  // What replacing deletes. Counted in the database, because another tab can change it at any time
  const [current, setCurrent] = useState<LibrarySize | null>(null);
  useEffect(() => {
    const subscription = liveQuery(async () => ({
      graphs: await db.repertoires.count(),
      folders: await db.folders.count(),
    })).subscribe({ next: setCurrent, error: console.error });
    return () => subscription.unsubscribe();
  }, []);

  // Focus the dialog and not a button, so a held Enter key from the file picker doesn't choose for the person
  const dialogRef = useCallback((el: HTMLDivElement | null) => {
    el?.focus();
  }, []);

  const close = useCallback(() => {
    if (!saving) onClose();
  }, [saving, onClose]);

  // The editor listens for arrow keys and undo anywhere in the page. Catch every key before it
  // does, and not only inside the dialog, which loses focus when saving disables its buttons.
  // A layout effect, because a normal one would start a moment after the dialog shows.
  useLayoutEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [close]);

  const choose = async (save: () => Promise<void>) => {
    setSaving(true);
    await save();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ backgroundColor: 'var(--color-overlay)' }}
      onClick={close}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="bg-card border border-border rounded-xl p-6 w-full max-w-sm max-h-full overflow-y-auto mx-4 outline-none"
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-dialog-title"
        aria-describedby="import-dialog-file"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id="import-dialog-title" className="text-lg font-medium text-primary mb-2">Import</h2>
        <p id="import-dialog-file" className="text-sm text-tertiary mb-5">
          This file has {describeSize(incoming)}.
        </p>

        <button
          className="w-full text-sm text-white rounded px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50"
          onClick={() => choose(onAdd)}
          disabled={saving}
          aria-describedby="import-dialog-add"
        >
          Add to my graphs
        </button>
        <p id="import-dialog-add" className="text-xs text-tertiary mt-2 mb-5">
          The graphs you have now stay as they are.
        </p>

        <button
          className="w-full text-sm text-white rounded px-4 py-2 bg-red-600 hover:bg-red-500 disabled:opacity-50"
          onClick={() => choose(onReplace)}
          disabled={saving || !current}
          aria-describedby="import-dialog-replace"
        >
          Replace everything
        </button>
        <p id="import-dialog-replace" className="text-xs text-tertiary mt-2 min-h-8">
          {current && `This deletes your ${describeSize(current)}. This cannot be undone.`}
        </p>

        <div className="flex justify-end mt-5">
          <button
            className="text-sm text-tertiary hover:text-secondary px-3 py-1.5 disabled:opacity-50"
            onClick={close}
            disabled={saving}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
