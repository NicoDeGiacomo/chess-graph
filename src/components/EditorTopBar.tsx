import { useState, useRef } from 'react';
import { Link, useNavigate } from 'react-router';
import { useRepertoire } from '../hooks/useRepertoire.tsx';
import { useUndoRedo } from '../hooks/useUndoRedo.tsx';
import { ActionsMenu, type MenuAction } from './ActionsMenu.tsx';
import { ConfirmDialog } from './ConfirmDialog.tsx';
import { ImportDialog } from './ImportDialog.tsx';
import { ImportPgnDialog } from './ImportPgnDialog.tsx';
import { ShareDialog } from './ShareDialog.tsx';
import { ThemeToggle } from './ThemeToggle.tsx';
import { NO_GRAPHS_ERROR, validateImportData } from '../utils/importValidation.ts';
import { libraryFromExport, type Library } from '../utils/library.ts';
import { exportPgn, pgnFileName } from '../utils/pgnExport.ts';
import type { ExportData } from '../types/index.ts';

const IMPORT_ERROR = 'Failed to import. Please check the file format.';

function downloadFile(contents: string, fileName: string, type: string) {
  const url = URL.createObjectURL(new Blob([contents], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}

interface EditorTopBarProps {
  panelOpen: boolean;
  onTogglePanel: () => void;
}

export function EditorTopBar({ panelOpen, onTogglePanel }: EditorTopBarProps) {
  const {
    state,
    deleteRepertoire,
    renameRepertoire,
    exportData,
    addLibrary,
    replaceLibrary,
  } = useRepertoire();
  const { clearGraph, undo, redo, canUndo, canRedo } = useUndoRedo();
  const { repertoire } = state;
  const navigate = useNavigate();

  const [isRenaming, setIsRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  // Read from the chosen file, waiting for the person to say what to do with it
  const [pendingImport, setPendingImport] = useState<Library | null>(null);
  const [showPgnImport, setShowPgnImport] = useState(false);
  const [showShare, setShowShare] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleExport = async () => {
    const data = await exportData();
    downloadFile(
      JSON.stringify(data, null, 2),
      `chess-graph-export-${new Date().toISOString().slice(0, 10)}.json`,
      'application/json',
    );
  };

  const handleExportPgn = () => {
    if (!repertoire) return;
    downloadFile(
      exportPgn(repertoire, state.nodesMap),
      pgnFileName(repertoire.name),
      'application/x-chess-pgn',
    );
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    // Otherwise choosing the same file again wouldn't be reported as a change
    e.target.value = '';
    try {
      const data: unknown = JSON.parse(await file.text());
      const error = validateImportData(data);
      if (error) {
        console.error('Import failed:', error);
        setImportError(error === NO_GRAPHS_ERROR ? error : IMPORT_ERROR);
        return;
      }
      setPendingImport(libraryFromExport(data as ExportData));
    } catch (err) {
      console.error('Import failed:', err);
      setImportError(IMPORT_ERROR);
    }
  };

  const finishImport = async (save: () => Promise<unknown>) => {
    try {
      await save();
      navigate('/repertoires');
    } catch (err) {
      console.error('Import failed:', err);
      setImportError(IMPORT_ERROR);
    }
    setPendingImport(null);
  };

  const startRename = () => {
    if (!repertoire) return;
    setRenameDraft(repertoire.name);
    setIsRenaming(true);
  };

  const handleRename = async () => {
    if (!repertoire || !renameDraft.trim()) return;
    await renameRepertoire(repertoire.id, renameDraft.trim());
    setIsRenaming(false);
  };

  const confirmDelete = async () => {
    if (!repertoire) return;
    await deleteRepertoire(repertoire.id);
    navigate('/repertoires');
  };

  const confirmClear = async () => {
    await clearGraph();
    setShowClearConfirm(false);
  };

  // Small screens don't have room for these in the bar, so they go in a menu there
  const menuActions: MenuAction[] = [
    { label: 'Rename', onSelect: startRename },
    { label: 'Share', onSelect: () => setShowShare(true) },
    { label: 'Export', onSelect: handleExport },
    { label: 'Import', onSelect: () => fileInputRef.current?.click() },
    { label: 'Import PGN', onSelect: () => setShowPgnImport(true) },
    { label: 'Export PGN', onSelect: handleExportPgn },
    { label: 'Clear', onSelect: () => setShowClearConfirm(true), danger: true },
    { label: 'Delete', onSelect: () => setShowDeleteConfirm(true), danger: true },
  ];

  return (
    <>
      <header className="h-12 border-b border-border-subtle flex items-center gap-3 px-4 bg-page shrink-0">
        {/* Panel toggle */}
        <button
          className="text-tertiary hover:text-secondary"
          onClick={onTogglePanel}
          aria-label="Toggle graph list"
          aria-expanded={panelOpen}
          data-testid="panel-toggle"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
            <path fillRule="evenodd" d="M2 4.75A.75.75 0 012.75 4h14.5a.75.75 0 010 1.5H2.75A.75.75 0 012 4.75zm0 5A.75.75 0 012.75 9h14.5a.75.75 0 010 1.5H2.75A.75.75 0 012 9.75zm0 5a.75.75 0 01.75-.75h14.5a.75.75 0 010 1.5H2.75a.75.75 0 01-.75-.75z" clipRule="evenodd" />
          </svg>
        </button>

        {/* Back button */}
        <Link
          to="/repertoires"
          className="text-tertiary hover:text-primary text-sm flex items-center gap-1"
          title="All Graphs"
          aria-label="Back to all graphs"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
            <path fillRule="evenodd" d="M17 10a.75.75 0 01-.75.75H5.612l4.158 3.96a.75.75 0 11-1.04 1.08l-5.5-5.25a.75.75 0 010-1.08l5.5-5.25a.75.75 0 111.04 1.08L5.612 9.25H16.25A.75.75 0 0117 10z" clipRule="evenodd" />
          </svg>
          <span className="hidden md:inline">Back</span>
        </Link>

        <div className="h-4 w-px bg-border shrink-0" />

        {/* Repertoire name + side. Takes the free space and is the only part that shrinks. */}
        <div className="flex-1 min-w-0 flex items-center gap-3">
          {isRenaming ? (
            <div className="flex items-center gap-1 min-w-0">
              <input
                autoFocus
                aria-label="Graph name"
                className="bg-card border border-border rounded px-2 py-0.5 text-sm text-primary outline-none focus:border-blue-500 w-40 min-w-0"
                value={renameDraft}
                onChange={(e) => setRenameDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleRename();
                  if (e.key === 'Escape') setIsRenaming(false);
                }}
              />
              <button
                className="text-xs text-blue-400 hover:text-blue-300"
                onClick={handleRename}
              >
                Save
              </button>
            </div>
          ) : (
            <>
              {repertoire && (
                <span className="text-sm text-primary font-medium truncate" title={repertoire.name}>{repertoire.name}</span>
              )}
              {repertoire && (
                <span className="text-xs text-muted">({repertoire.side})</span>
              )}
              <button
                className="hidden md:block text-xs text-muted hover:text-secondary"
                onClick={startRename}
                title="Rename graph"
              >
                Rename
              </button>
            </>
          )}
        </div>

        {/* Undo */}
        <button
          className={`text-xs ${canUndo ? 'text-tertiary hover:text-secondary' : 'text-tertiary opacity-30 cursor-default'}`}
          onClick={canUndo ? undo : undefined}
          disabled={!canUndo}
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
            <path fillRule="evenodd" d="M7.793 2.232a.75.75 0 01-.025 1.06L3.622 7.25h10.003a5.375 5.375 0 010 10.75H10.75a.75.75 0 010-1.5h2.875a3.875 3.875 0 000-7.75H3.622l4.146 3.957a.75.75 0 01-1.036 1.085l-5.5-5.25a.75.75 0 010-1.085l5.5-5.25a.75.75 0 011.06.025z" clipRule="evenodd" />
          </svg>
        </button>

        {/* Redo */}
        <button
          className={`text-xs ${canRedo ? 'text-tertiary hover:text-secondary' : 'text-tertiary opacity-30 cursor-default'}`}
          onClick={canRedo ? redo : undefined}
          disabled={!canRedo}
          title="Redo (Ctrl+Shift+Z)"
          aria-label="Redo"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-4 h-4">
            <path fillRule="evenodd" d="M12.207 2.232a.75.75 0 00.025 1.06l4.146 3.958H6.375a5.375 5.375 0 000 10.75H9.25a.75.75 0 000-1.5H6.375a3.875 3.875 0 010-7.75h10.003l-4.146 3.957a.75.75 0 001.036 1.085l5.5-5.25a.75.75 0 000-1.085l-5.5-5.25a.75.75 0 00-1.06.025z" clipRule="evenodd" />
          </svg>
        </button>

        <div className="h-4 w-px bg-border shrink-0" />

        <div className="hidden md:flex items-center gap-3 whitespace-nowrap">
          {/* Clear */}
          <button
            className="text-xs text-muted hover:text-red-400"
            onClick={() => setShowClearConfirm(true)}
            title="Clear graph"
          >
            Clear
          </button>

          {/* Delete */}
          <button
            className="text-xs text-muted hover:text-red-400"
            onClick={() => setShowDeleteConfirm(true)}
            title="Delete graph"
          >
            Delete
          </button>

          <div className="h-4 w-px bg-border" />

          {/* Share */}
          <button
            className="text-xs text-tertiary hover:text-secondary"
            onClick={() => setShowShare(true)}
            title="Make a link to a copy of this graph"
          >
            Share
          </button>

          {/* Export */}
          <button
            className="text-xs text-tertiary hover:text-secondary"
            onClick={handleExport}
          >
            Export
          </button>

          {/* Import */}
          <button
            className="text-xs text-tertiary hover:text-secondary"
            onClick={() => fileInputRef.current?.click()}
          >
            Import
          </button>

          {/* Import PGN */}
          <button
            className="text-xs text-tertiary hover:text-secondary"
            onClick={() => setShowPgnImport(true)}
            data-testid="import-pgn-btn"
          >
            Import PGN
          </button>

          {/* Export PGN */}
          <button
            className="text-xs text-tertiary hover:text-secondary"
            onClick={handleExportPgn}
            title="Download this graph as a PGN file"
          >
            Export PGN
          </button>

          <div className="h-4 w-px bg-border" />
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json"
          className="hidden"
          onChange={handleImportFile}
        />

        <ThemeToggle />

        <ActionsMenu label="Graph actions" actions={menuActions} className="md:hidden" />
      </header>

      <ConfirmDialog
        open={showDeleteConfirm}
        title="Delete Graph"
        message={`Delete "${repertoire?.name ?? ''}"? This cannot be undone.`}
        confirmLabel="Delete"
        confirmStyle="red"
        onConfirm={confirmDelete}
        onClose={() => setShowDeleteConfirm(false)}
      />

      <ConfirmDialog
        open={showClearConfirm}
        title="Clear Graph"
        message="Remove all moves and keep only the starting position?"
        confirmLabel="Clear"
        confirmStyle="red"
        onConfirm={confirmClear}
        onClose={() => setShowClearConfirm(false)}
      />

      <ConfirmDialog
        open={importError !== null}
        title="Import Failed"
        message={importError ?? ''}
        confirmLabel="OK"
        confirmStyle="blue"
        onConfirm={() => setImportError(null)}
        onClose={() => setImportError(null)}
      />

      {pendingImport && (
        <ImportDialog
          incoming={{ graphs: pendingImport.repertoires.length, folders: pendingImport.folders.length }}
          onAdd={() => finishImport(() => addLibrary(pendingImport))}
          onReplace={() => finishImport(() => replaceLibrary(pendingImport))}
          onClose={() => setPendingImport(null)}
        />
      )}

      <ImportPgnDialog
        open={showPgnImport}
        onClose={() => setShowPgnImport(false)}
      />

      {showShare && repertoire && (
        <ShareDialog
          repertoire={repertoire}
          nodesMap={state.nodesMap}
          onClose={() => setShowShare(false)}
        />
      )}
    </>
  );
}
