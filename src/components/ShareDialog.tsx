import { useEffect, useRef, useState } from 'react';
import { liveQuery } from 'dexie';
import { db } from '../db/index.ts';
import type { Repertoire, RepertoireNode, SharedLink } from '../types/index.ts';
import { describeShareError, sharedGraphUrl } from '../utils/shareApi.ts';
import { deleteLink, shareGraph } from '../utils/sharedLinks.ts';
import { Dialog } from './Dialog.tsx';

interface ShareDialogProps {
  repertoire: Repertoire;
  nodesMap: Map<string, RepertoireNode>;
  onClose: () => void;
}

/** Copies text, and says so for a moment. */
function useCopy() {
  const [copied, setCopied] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch (err) {
      // The browser can refuse. The link is still there to select.
      console.error('Copying failed:', err);
      return;
    }
    setCopied(text);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(null), 1500);
  };
  return { copied, copy };
}

/**
 * Makes a link to a copy of the graph, and lists the links this browser made for it. Nothing is
 * sent to the server before "Create link".
 */
export function ShareDialog({ repertoire, nodesMap, onClose }: ShareDialogProps) {
  const [includeComments, setIncludeComments] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newLink, setNewLink] = useState<SharedLink | null>(null);
  const { copied, copy } = useCopy();

  // Read from the database, because the shared page can delete a link in another tab
  const [links, setLinks] = useState<SharedLink[]>([]);
  useEffect(() => {
    const subscription = liveQuery(() =>
      db.sharedLinks.where('repertoireId').equals(repertoire.id).sortBy('createdAt'),
    ).subscribe({ next: (found) => setLinks(found.reverse()), error: console.error });
    return () => subscription.unsubscribe();
  }, [repertoire.id]);

  const createLink = async () => {
    setError(null);
    setCreating(true);
    try {
      // The link is kept even if the dialog closed meanwhile, so it can still be deleted
      setNewLink(await shareGraph(repertoire, nodesMap, { includeComments }));
    } catch (err) {
      setError(describeShareError(err));
    } finally {
      setCreating(false);
    }
  };

  return (
    <Dialog
      titleId="share-dialog-title"
      describedBy="share-dialog-description"
      onClose={onClose}
      className="rounded-xl p-6 w-full max-w-md max-h-full overflow-y-auto mx-4"
    >
      <h2 id="share-dialog-title" className="text-lg font-medium text-primary mb-2">Share</h2>
      <p id="share-dialog-description" className="text-sm text-tertiary mb-4">
        Creates a link to a copy of this graph, saved on Chess Graph&apos;s server. Anyone with the
        link can see the graph. Changes you make later don&apos;t change the link&apos;s copy.
      </p>

      <label className="flex items-center gap-2 text-sm text-secondary mb-4">
        <input
          type="checkbox"
          checked={includeComments}
          onChange={(e) => setIncludeComments(e.target.checked)}
          className="accent-blue-600"
        />
        Include comments
      </label>

      <button
        className="w-full text-sm text-white rounded px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50"
        onClick={createLink}
        disabled={creating}
      >
        {creating ? 'Creating link…' : 'Create link'}
      </button>

      {error && (
        <p role="alert" className="text-sm text-red-400 mt-3">{error}</p>
      )}

      {newLink && (
        <div className="mt-4">
          <label htmlFor="share-dialog-link" className="block text-xs text-tertiary mb-1">Link</label>
          <div className="flex gap-2">
            <input
              id="share-dialog-link"
              readOnly
              value={sharedGraphUrl(newLink.id)}
              onFocus={(e) => e.target.select()}
              className="flex-1 min-w-0 bg-input border border-border rounded px-2 py-1 text-sm text-primary font-mono outline-none focus:border-blue-500"
            />
            <button
              className="text-sm text-white rounded px-3 py-1 bg-blue-600 hover:bg-blue-500 shrink-0"
              onClick={() => copy(sharedGraphUrl(newLink.id))}
            >
              {copied === sharedGraphUrl(newLink.id) ? 'Copied' : 'Copy link'}
            </button>
          </div>
        </div>
      )}

      <LinkList
        links={links}
        copied={copied}
        onCopy={copy}
        onDeleted={(id) => setNewLink((link) => (link?.id === id ? null : link))}
      />

      <div className="flex justify-end mt-5">
        <button className="text-sm text-tertiary hover:text-secondary px-3 py-1.5" onClick={onClose}>
          Done
        </button>
      </div>
    </Dialog>
  );
}

interface LinkListProps {
  links: SharedLink[];
  copied: string | null;
  onCopy: (url: string) => void;
  onDeleted: (id: string) => void;
}

/** The links this browser made for the graph, each of which it can copy or delete. */
function LinkList({ links, copied, onCopy, onDeleted }: LinkListProps) {
  // The link waiting for the person to confirm its deletion, and the one being deleted
  const [confirming, setConfirming] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const remove = async (link: SharedLink) => {
    setError(null);
    setDeleting(link.id);
    try {
      await deleteLink(link);
      onDeleted(link.id);
      setConfirming(null);
    } catch (err) {
      setError(describeShareError(err));
    } finally {
      setDeleting(null);
    }
  };

  return (
    <section className="mt-6" aria-labelledby="share-dialog-links">
      <h3 id="share-dialog-links" className="text-sm font-medium text-primary mb-2">
        Links made in this browser
      </h3>
      {links.length === 0 ? (
        <p className="text-xs text-faint italic">No links yet.</p>
      ) : (
        <ul className="space-y-2" data-testid="share-links">
          {links.map((link) => {
            const url = sharedGraphUrl(link.id);
            return (
              <li key={link.id} className="bg-input rounded p-2 text-xs" data-testid="share-link">
                <div className="font-mono text-secondary break-all">{url}</div>
                <div className="text-muted mt-0.5">
                  {new Date(link.createdAt).toLocaleString()} · {link.includesComments ? 'with comments' : 'without comments'}
                </div>
                {confirming === link.id ? (
                  <div className="mt-1.5">
                    <p className="text-tertiary">Anyone who opens this link will see that it was deleted.</p>
                    <div className="flex gap-3 mt-1">
                      <button
                        className="text-red-400 hover:text-red-300 disabled:opacity-50"
                        onClick={() => remove(link)}
                        disabled={deleting === link.id}
                      >
                        {deleting === link.id ? 'Deleting…' : 'Delete'}
                      </button>
                      <button
                        className="text-tertiary hover:text-secondary disabled:opacity-50"
                        onClick={() => setConfirming(null)}
                        disabled={deleting === link.id}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex gap-3 mt-1.5">
                    <button
                      className="text-blue-400 hover:text-blue-300"
                      onClick={() => onCopy(url)}
                      aria-label={`Copy ${url}`}
                    >
                      {copied === url ? 'Copied' : 'Copy'}
                    </button>
                    <button
                      className="text-red-400 hover:text-red-300"
                      onClick={() => setConfirming(link.id)}
                      aria-label={`Delete link ${url}`}
                    >
                      Delete link
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {error && <p role="alert" className="text-sm text-red-400 mt-2">{error}</p>}
      <p className="text-xs text-tertiary mt-3">
        A link can only be deleted from the browser that made it. Clearing this browser&apos;s data
        for Chess Graph removes that option.
      </p>
    </section>
  );
}
