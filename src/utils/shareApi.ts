import { MAX_SHARED_GRAPH_NODES } from './sharedGraph.ts';

/** Why a request about a shared graph failed. */
export type ShareFailure =
  | 'offline'
  | 'rate-limited'
  | 'too-big'
  | 'not-configured'
  | 'invalid'
  | 'not-found'
  | 'wrong-key'
  | 'server';

export class ShareRequestError extends Error {
  readonly failure: ShareFailure;

  constructor(failure: ShareFailure) {
    super(`Shared graph request failed: ${failure}`);
    this.name = 'ShareRequestError';
    this.failure = failure;
  }
}

/** What to tell the person, for each failure. */
export function describeShareFailure(failure: ShareFailure): string {
  switch (failure) {
    case 'offline':
      return "Couldn't reach Chess Graph's server. Check your internet connection and try again.";
    case 'rate-limited':
      return 'Too many links were made from your connection in the last few minutes. Wait a few minutes and try again.';
    case 'too-big':
      return `This graph is too big to share. A link holds up to ${MAX_SHARED_GRAPH_NODES.toLocaleString('en-US')} positions and 1 MB. Try without comments, or share a smaller graph.`;
    case 'not-configured':
      return "Sharing isn't available on this copy of Chess Graph.";
    case 'invalid':
      return "This graph can't be shared, because part of it isn't what Chess Graph makes, such as a color from another app or a start from another position.";
    case 'not-found':
      return "This link doesn't exist, or it was deleted.";
    case 'wrong-key':
      return "This browser doesn't have the key that deletes this link.";
    case 'server':
      return "Chess Graph's server had a problem. Try again in a moment.";
  }
}

/**
 * What to tell the person about any error while sharing. An error other than a failed request is
 * a bug, so it is reported to Sentry too.
 */
export function describeShareError(err: unknown): string {
  if (err instanceof ShareRequestError) return describeShareFailure(err.failure);
  reportError(err);
  return 'Something went wrong. Try again.';
}

/** The address of a shared graph. */
export function sharedGraphUrl(id: string): string {
  return `${window.location.origin}/g/${id}`;
}

/** Uploads a graph prepared with prepareSharedGraph. Resolves to its link's ID and delete key. */
export async function createSharedGraph(body: string): Promise<{ id: string; deleteKey: string }> {
  const response = await send('/api/graphs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
  });
  const link = (await readJson(response)) as { id?: unknown; deleteKey?: unknown } | null;
  if (typeof link?.id !== 'string' || typeof link.deleteKey !== 'string') {
    throw new ShareRequestError('server');
  }
  return { id: link.id, deleteKey: link.deleteKey };
}

/** The shared graph as the server sends it, not yet checked. */
export async function fetchSharedGraph(id: string): Promise<unknown> {
  const response = await send(`/api/graphs/${encodeURIComponent(id)}`, {});
  return readJson(response);
}

/** Deletes a shared graph. A graph that is already gone counts as deleted. */
export async function deleteSharedGraph(id: string, deleteKey: string): Promise<void> {
  try {
    await send(`/api/graphs/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      // In a header, because error reports record request addresses, and never headers
      headers: { Authorization: `Bearer ${deleteKey}` },
    });
  } catch (err) {
    if (err instanceof ShareRequestError && err.failure === 'not-found') return;
    throw err;
  }
}

async function send(path: string, init: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new ShareRequestError('offline');
  }
  if (!response.ok) throw new ShareRequestError(await failureOf(response));
  return response;
}

/** The body as JSON. Anything else, such as a page from a wrong rewrite, is the server's problem. */
async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    throw new ShareRequestError('server');
  }
}

async function failureOf(response: Response): Promise<ShareFailure> {
  switch (response.status) {
    case 400:
      return 'invalid';
    case 403:
      return 'wrong-key';
    case 404:
      return 'not-found';
    case 413:
      return 'too-big';
    case 429:
      return 'rate-limited';
    case 503: {
      const body = (await response.json().catch(() => null)) as { error?: string } | null;
      return body?.error === 'not-configured' ? 'not-configured' : 'server';
    }
    default:
      return 'server';
  }
}
