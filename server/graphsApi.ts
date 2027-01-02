import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { MAX_SHARED_GRAPH_BYTES, readSharedGraph, type SharedGraph } from '../src/utils/sharedGraph.ts';

/** Where shared graphs are kept: one JSON file per graph, under its ID. */
export interface GraphStorage {
  /** Saves a new file. Returns false, and leaves the file as it was, if one has the ID already. */
  create(id: string, contents: string): Promise<boolean>;
  /** The file saved under the ID, or null if there is none. */
  read(id: string): Promise<string | null>;
  delete(id: string): Promise<void>;
}

export interface GraphsApiOptions {
  /** Null where no store is set up, as in a fork of the repository. */
  storage: GraphStorage | null;
  /** A second key, which deletes any graph. From an environment variable, so only the owner has it. */
  ownerKey?: string;
  /** Removes the CDN's copies of the responses with this cache tag. */
  purgeCache?: (tag: string) => Promise<void>;
  now?: () => number;
}

/** The cache tag of the responses for one graph. */
function cacheTag(id: string): string {
  return `graph-${id}`;
}

const ID_LENGTH = 12;
const ID_CHARACTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const ID_PATTERN = /^[A-Za-z0-9]{12}$/;

/** How many new IDs to try when one is taken. With 62^12 IDs, the second one is already never needed. */
const ID_ATTEMPTS = 5;

/**
 * How long the CDN keeps a graph. Deleting one purges it sooner. The limit only matters if that
 * purge fails: the copy then lasts this long.
 */
const GRAPH_CDN_SECONDS = 24 * 60 * 60;

/** How long the CDN keeps a 404, which saves a trip to the store for a link opened many times. */
const NOT_FOUND_CDN_SECONDS = 60;

/**
 * Answers the requests for shared graphs:
 *
 * - `POST /api/graphs` with a graph saves it: `201` with its ID and delete key.
 * - `GET /api/graphs/<id>` gives the graph back, or `404`.
 * - `DELETE /api/graphs/<id>` with the delete key in `Authorization: Bearer <key>` deletes it:
 *   `204`, or `403` for a wrong or missing key.
 *
 * The ID can also come as `/api/graphs?id=<id>`, which is where vercel.json sends `/api/graphs/<id>`.
 * Without a store, every request gets `503`.
 */
export async function handleGraphsRequest(request: Request, options: GraphsApiOptions): Promise<Response> {
  const route = routeOf(new URL(request.url));
  if (route === null) return json(404, { error: 'not-found' });

  const allowed = route.id === null ? ['POST'] : ['GET', 'DELETE'];
  if (!allowed.includes(request.method)) {
    return json(405, { error: 'method-not-allowed' }, { Allow: allowed.join(', ') });
  }

  const { storage } = options;
  if (storage === null) return json(503, { error: 'not-configured' });

  try {
    if (route.id === null) return await createGraph(request, storage, options);
    if (request.method === 'GET') return await openGraph(route.id, storage);
    return await deleteGraph(request, route.id, storage, options);
  } catch (err) {
    // Only the error: never the graph or a key
    console.error('Shared graph request failed:', err);
    return json(500, { error: 'server' });
  }
}

async function createGraph(request: Request, storage: GraphStorage, { now = Date.now }: GraphsApiOptions) {
  // A form on another site can post text, but not JSON without asking first
  if (!/^application\/json\b/.test(request.headers.get('Content-Type') ?? '')) {
    return json(415, { error: 'not-json' });
  }
  const text = await readText(request, MAX_SHARED_GRAPH_BYTES);
  if (text === null) return json(413, { error: 'too-big' });

  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return json(400, { error: 'invalid', reason: 'The body is not JSON' });
  }
  const read = readSharedGraph(data);
  if (!read.ok) {
    return json(read.tooBig ? 413 : 400, { error: read.tooBig ? 'too-big' : 'invalid', reason: read.reason });
  }

  const deleteKey = randomBytes(32).toString('base64url');
  // The graph as read, so only the fields of the format are stored
  const stored: StoredGraph = { ...read.graph, createdAt: now(), deleteKeyHash: sha256(deleteKey) };
  const contents = JSON.stringify(stored);
  for (let attempt = 0; attempt < ID_ATTEMPTS; attempt++) {
    const id = randomId();
    if (await storage.create(id, contents)) return json(201, { id, deleteKey });
  }
  throw new Error(`No free ID after ${ID_ATTEMPTS} attempts`);
}

async function openGraph(id: string, storage: GraphStorage) {
  const stored = await readStored(storage, id);
  if (stored === null) {
    return json(404, { error: 'not-found' }, cachedFor(NOT_FOUND_CDN_SECONDS, id));
  }
  // The hash stays on the server
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { deleteKeyHash, ...graph } = stored;
  return json(200, graph, cachedFor(GRAPH_CDN_SECONDS, id));
}

async function deleteGraph(request: Request, id: string, storage: GraphStorage, options: GraphsApiOptions) {
  const stored = await readStored(storage, id);
  if (stored === null) return json(404, { error: 'not-found' });

  const key = bearerToken(request);
  const { ownerKey, purgeCache } = options;
  const allowed = key !== null && (
    sameHash(sha256(key), stored.deleteKeyHash) || (!!ownerKey && sameHash(sha256(key), sha256(ownerKey)))
  );
  if (!allowed) return json(403, { error: 'wrong-key' });

  await storage.delete(id);
  try {
    await purgeCache?.(cacheTag(id));
  } catch (err) {
    // The file is gone, and the CDN's copy goes after GRAPH_CDN_SECONDS
    console.error('Purging a deleted graph from the CDN failed:', err);
  }
  return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
}

/** What is saved for each graph: the graph, when it was shared and the hash of its delete key. */
interface StoredGraph extends SharedGraph {
  createdAt: number;
  deleteKeyHash: string;
}

async function readStored(storage: GraphStorage, id: string): Promise<StoredGraph | null> {
  // An ID that can't exist isn't looked up
  if (!ID_PATTERN.test(id)) return null;
  const contents = await storage.read(id);
  return contents === null ? null : (JSON.parse(contents) as StoredGraph);
}

/**
 * The request's path: `{ id: null }` for `/api/graphs`, the ID for `/api/graphs/<id>` or
 * `/api/graphs?id=<id>`, and null for any other path.
 */
function routeOf(url: URL): { id: string | null } | null {
  const match = /^\/api\/graphs(?:\/([^/]*))?\/?$/.exec(url.pathname);
  if (!match) return null;
  return { id: match[1] || url.searchParams.get('id') || null };
}

/** The request's body as text, or null if it is over `limit` bytes. Stops reading at the limit. */
async function readText(request: Request, limit: number): Promise<string | null> {
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
    length += chunk.value.length;
    if (length > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(chunk.value);
  }
  return Buffer.concat(chunks).toString('utf8');
}

/** The key in an `Authorization: Bearer <key>` header, or null. */
function bearerToken(request: Request): string | null {
  const match = /^Bearer (.+)$/.exec(request.headers.get('Authorization') ?? '');
  return match ? match[1] : null;
}

function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

/** Compares two SHA-256 hashes in constant time, so the time taken says nothing about the key. */
function sameHash(a: string, b: string): boolean {
  const left = Buffer.from(a, 'hex');
  const right = Buffer.from(b, 'hex');
  return left.length === right.length && timingSafeEqual(left, right);
}

/** 12 letters and digits from a secure source. No punctuation, which chat apps leave off the end of a link. */
function randomId(): string {
  let id = '';
  for (let i = 0; i < ID_LENGTH; i++) id += ID_CHARACTERS[randomInt(ID_CHARACTERS.length)];
  return id;
}

/**
 * Headers that let Vercel's CDN keep the response for `seconds`, tagged with the graph's ID so a
 * delete can purge it. Vercel-CDN-Cache-Control isn't passed on, and browsers check again each
 * time, so they never show a deleted graph from their own cache.
 */
function cachedFor(seconds: number, id: string): Record<string, string> {
  return {
    'Cache-Control': 'public, max-age=0, must-revalidate',
    'Vercel-CDN-Cache-Control': `max-age=${seconds}`,
    'Vercel-Cache-Tag': cacheTag(id),
  };
}

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      // A shared graph is private to those who have its link
      'X-Robots-Tag': 'noindex',
      ...headers,
    },
  });
}
