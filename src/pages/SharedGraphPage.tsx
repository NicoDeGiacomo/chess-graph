import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { liveQuery } from 'dexie';
import { db } from '../db/index.ts';
import { useArrowKeyNav } from '../hooks/useArrowKeyNav.ts';
import { useCollapsedNodes } from '../hooks/useCollapsedNodes.ts';
import { useDocumentMeta } from '../hooks/useDocumentMeta.ts';
import { GraphViewProvider, type GraphView } from '../hooks/useGraphView.tsx';
import { useRepertoire } from '../hooks/useRepertoire.tsx';
import { ActionsMenu, type MenuAction } from '../components/ActionsMenu.tsx';
import { ConfirmDialog } from '../components/ConfirmDialog.tsx';
import { ExternalLink } from '../components/ExternalLink.tsx';
import { GraphAndBoard } from '../components/GraphAndBoard.tsx';
import { ThemeToggle } from '../components/ThemeToggle.tsx';
import type { Repertoire, RepertoireNode, RepertoireSide, SharedLink } from '../types/index.ts';
import { readSharedGraph, repertoireFromSharedGraph } from '../utils/sharedGraph.ts';
import { ShareRequestError, describeShareError, fetchSharedGraph } from '../utils/shareApi.ts';
import { deleteLink as deleteOwnLink } from '../utils/sharedLinks.ts';
import { SharedGraphFailed, SharedGraphLoading, SharedGraphMissing } from './SharedGraphStatus.tsx';

type LoadState =
  | { status: 'loading' }
  | { status: 'missing'; deleted: boolean }
  | { status: 'failed'; message: string }
  | { status: 'ready'; repertoire: Repertoire; nodes: RepertoireNode[] };

/** Where a shared graph is reported: a new GitHub issue, as on the privacy page, with only its ID filled in. */
function reportUrl(id: string): string {
  return `https://github.com/NicoDeGiacomo/chess-graph/issues/new?body=${encodeURIComponent(`Shared graph ID: ${id}`)}`;
}

/**
 * The page of a shared graph, at /g/<id>. It shows the graph as it was shared, and nothing on it
 * can change the graph. The graph stays in memory: it is written to the browser's database only
 * when the visitor saves a copy.
 */
export function SharedGraphPage() {
  const { id = '' } = useParams<{ id: string }>();
  const [load, setLoad] = useState<LoadState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      let data: unknown;
      try {
        data = await fetchSharedGraph(id);
      } catch (err) {
        if (cancelled) return;
        setLoad(err instanceof ShareRequestError && err.failure === 'not-found'
          ? { status: 'missing', deleted: false }
          : { status: 'failed', message: describeShareError(err) });
        return;
      }
      if (cancelled) return;
      // The same checks as the server's, in case what arrived isn't what it stored
      const read = readSharedGraph(data);
      if (!read.ok) {
        console.error('The shared graph failed the checks:', read.reason);
        setLoad({ status: 'failed', message: "This graph has something Chess Graph doesn't expect, so it can't be shown." });
        return;
      }
      setLoad({ status: 'ready', ...repertoireFromSharedGraph(read) });
    })();
    return () => { cancelled = true; };
  }, [id, attempt]);

  // The link, if this browser made it, with the key that deletes it
  const [ownLink, setOwnLink] = useState<SharedLink | null>(null);
  useEffect(() => {
    const subscription = liveQuery(() => db.sharedLinks.get(id)).subscribe({
      next: (link) => setOwnLink(link ?? null),
      error: console.error,
    });
    return () => subscription.unsubscribe();
  }, [id]);

  switch (load.status) {
    case 'loading':
      return <SharedGraphLoading />;
    case 'missing':
      return <SharedGraphMissing deleted={load.deleted} />;
    case 'failed':
      return (
        <SharedGraphFailed
          message={load.message}
          onRetry={() => {
            setLoad({ status: 'loading' });
            setAttempt((n) => n + 1);
          }}
        />
      );
    case 'ready':
      return (
        <SharedGraph
          id={id}
          repertoire={load.repertoire}
          nodes={load.nodes}
          ownLink={ownLink}
          onDeleted={() => setLoad({ status: 'missing', deleted: true })}
        />
      );
  }
}

interface SharedGraphProps {
  id: string;
  repertoire: Repertoire;
  nodes: RepertoireNode[];
  /** The link, if this browser made it. */
  ownLink: SharedLink | null;
  onDeleted: () => void;
}

function SharedGraph({ id, repertoire, nodes, ownLink, onDeleted }: SharedGraphProps) {
  const navigate = useNavigate();
  const { addLibrary } = useRepertoire();
  const nodesMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(repertoire.rootNodeId);
  // Flipping turns the board round here, and changes nothing that a copy saves
  const [orientation, setOrientation] = useState<RepertoireSide>(repertoire.side);

  const { collapsedNodes, toggleCollapse } = useCollapsedNodes(repertoire.id, nodesMap, selectedNodeId, setSelectedNodeId);
  const nodePositionsRef = useRef(new Map<string, { x: number; y: number }>());
  const navState = useMemo(() => ({ selectedNodeId, nodesMap }), [selectedNodeId, nodesMap]);
  useArrowKeyNav(navState, setSelectedNodeId, collapsedNodes, toggleCollapse, nodePositionsRef);

  const view = useMemo<GraphView>(() => ({
    repertoire: { name: repertoire.name, side: orientation, rootNodeId: repertoire.rootNodeId },
    nodesMap,
    selectedNodeId,
    selectNode: setSelectedNodeId,
    flipBoard: () => setOrientation((side) => (side === 'white' ? 'black' : 'white')),
    editor: null,
  }), [repertoire, orientation, nodesMap, selectedNodeId]);

  useDocumentMeta({
    title: `${repertoire.name} — Chess Graph`,
    description: 'A chess graph someone shared with you. Explore its moves and variations on Chess Graph.',
    noindex: true,
  });

  const [saving, setSaving] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const saveCopy = async () => {
    // A second click must not save a second copy
    if (saving) return;
    setSaving(true);
    try {
      // With new IDs, in no folder, and next to the visitor's own graphs
      const copy = await addLibrary({ repertoires: [repertoire], nodes, folders: [] });
      navigate(`/repertoire/${copy.repertoires[0].id}`);
    } catch (err) {
      reportError(err);
      setError("Couldn't save the copy in this browser. Try again.");
      setSaving(false);
    }
  };

  const deleteLink = async () => {
    if (!ownLink) return;
    setDeleting(true);
    try {
      await deleteOwnLink(ownLink);
      onDeleted();
    } catch (err) {
      setError(describeShareError(err));
      setDeleting(false);
      setConfirmingDelete(false);
    }
  };

  // Small screens don't have room for these in the bar, so they go in a menu there
  const menuActions: MenuAction[] = [
    ...(ownLink ? [{ label: 'Delete link', onSelect: () => setConfirmingDelete(true), danger: true }] : []),
    { label: 'Report this graph', onSelect: () => window.open(reportUrl(id), '_blank', 'noopener,noreferrer') },
  ];

  return (
    <GraphViewProvider value={view}>
      <main className="h-screen bg-page text-primary flex flex-col overflow-hidden">
        <header className="h-12 border-b border-border-subtle flex items-center gap-3 px-4 bg-page shrink-0">
          <Link to="/" className="shrink-0" aria-label="Chess Graph home page">
            <img src="/favicon.svg" alt="" width="20" height="20" />
          </Link>

          <div className="h-4 w-px bg-border shrink-0" />

          {/* The name takes the free space and is the only part that shrinks */}
          <div className="flex-1 min-w-0 flex items-center gap-3">
            <h1 className="text-sm text-primary font-medium truncate" title={repertoire.name}>{repertoire.name}</h1>
            <span className="text-xs text-muted">({repertoire.side})</span>
            <span className="hidden md:inline text-xs text-muted">Shared graph</span>
          </div>

          <div className="hidden md:flex items-center gap-3 whitespace-nowrap">
            <ExternalLink href={reportUrl(id)} className="text-xs text-muted hover:text-secondary">
              Report this graph
            </ExternalLink>
            {ownLink && (
              <button
                className="text-xs text-muted hover:text-red-400"
                onClick={() => setConfirmingDelete(true)}
                title="Delete this link for everyone who has it"
              >
                Delete link
              </button>
            )}
            <div className="h-4 w-px bg-border" />
          </div>

          <button
            className="text-xs text-white bg-blue-600 hover:bg-blue-500 rounded px-3 py-1 whitespace-nowrap disabled:opacity-50"
            onClick={saveCopy}
            disabled={saving}
            title="Add a copy of this graph to your graphs, to edit it"
          >
            {saving ? 'Saving…' : 'Save a copy'}
          </button>

          <ThemeToggle />

          <ActionsMenu label="Shared graph actions" actions={menuActions} className="md:hidden" />
        </header>

        <div className="flex flex-1 min-h-0">
          <GraphAndBoard
            firstOnPhones="graph"
            collapsedNodes={collapsedNodes}
            toggleCollapse={toggleCollapse}
            nodePositionsRef={nodePositionsRef}
          />
        </div>
      </main>

      <ConfirmDialog
        open={confirmingDelete}
        title="Delete link"
        message={deleting
          ? 'Deleting…'
          : "Delete this link? Anyone who opens it will see that the graph is gone. Copies people saved stay theirs."}
        confirmLabel="Delete link"
        confirmStyle="red"
        onConfirm={deleting ? () => {} : deleteLink}
        onClose={() => { if (!deleting) setConfirmingDelete(false); }}
      />

      <ConfirmDialog
        open={error !== null}
        title="Something went wrong"
        message={error ?? ''}
        confirmLabel="OK"
        confirmStyle="blue"
        onConfirm={() => setError(null)}
        onClose={() => setError(null)}
      />
    </GraphViewProvider>
  );
}
