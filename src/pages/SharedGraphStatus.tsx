import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useDocumentMeta } from '../hooks/useDocumentMeta.ts';
import { ThemeToggle } from '../components/ThemeToggle.tsx';

// What the page of a shared graph says before it has the graph. Kept apart from that page, which
// needs the browser's database, so the prerender can render the loading state.

/** The title and preview text of every shared link, which say nothing about its graph. The prerender's are the same. */
const SHARED_GRAPH_META = {
  title: 'Shared graph — Chess Graph',
  description: 'A chess graph someone shared with you. Open it to explore its moves and variations on Chess Graph.',
  noindex: true,
};

function StatusPage({ children }: { children: ReactNode }) {
  useDocumentMeta(SHARED_GRAPH_META);
  return (
    <div className="relative min-h-screen bg-page text-primary flex items-center justify-center p-6">
      <ThemeToggle className="absolute top-4 right-4" />
      <div className="text-center max-w-md">{children}</div>
    </div>
  );
}

export function SharedGraphLoading() {
  return (
    <StatusPage>
      <p className="text-muted">Loading the shared graph…</p>
    </StatusPage>
  );
}

/** For a link that doesn't exist, or whose graph was deleted. */
export function SharedGraphMissing({ deleted = false }: { deleted?: boolean }) {
  return (
    <StatusPage>
      <h1 className="text-2xl font-bold mb-4">{deleted ? 'Link deleted' : 'Graph not found'}</h1>
      <p className="text-tertiary mb-8">
        {deleted
          ? 'You deleted this link. Anyone who opens it now sees that the graph is gone.'
          : "This link doesn't exist, or the person who shared it deleted it."}
      </p>
      <div className="flex flex-wrap gap-3 justify-center">
        <Link
          to="/"
          className="inline-block bg-blue-600 hover:bg-blue-500 text-white font-medium rounded-lg px-5 py-2.5 transition-colors"
        >
          Go to the home page
        </Link>
        <Link
          to="/repertoires"
          className="inline-block border border-border hover:bg-card text-primary font-medium rounded-lg px-5 py-2.5 transition-colors"
        >
          Open my graphs
        </Link>
      </div>
    </StatusPage>
  );
}

/** For a graph that couldn't be loaded, with a button to try again. */
export function SharedGraphFailed({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <StatusPage>
      <h1 className="text-2xl font-bold mb-4">Couldn&apos;t open the graph</h1>
      <p role="alert" className="text-tertiary mb-8">{message}</p>
      <button
        className="bg-blue-600 hover:bg-blue-500 text-white font-medium rounded-lg px-5 py-2.5 transition-colors"
        onClick={onRetry}
      >
        Try again
      </button>
    </StatusPage>
  );
}
