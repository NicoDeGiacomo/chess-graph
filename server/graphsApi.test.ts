import { createHash } from 'node:crypto';
import { describe, it, expect } from 'vitest';
import { buildExampleRepertoire } from '../src/db/exampleRepertoire.ts';
import { prepareSharedGraph } from '../src/utils/sharedGraph.ts';
import { handleGraphsRequest, type GraphsApiOptions } from './graphsApi.ts';
import { memoryStorage } from './memoryStorage.ts';

const ORIGIN = 'https://www.chessgraph.net';

function exampleBody(): string {
  const { repertoire, nodes } = buildExampleRepertoire(1000);
  const prepared = prepareSharedGraph(repertoire, new Map(nodes.map((n) => [n.id, n])), { includeComments: true });
  if (!prepared.ok) throw new Error(prepared.reason);
  return prepared.body;
}

/** The ID and delete key a POST answers with. */
async function linkOf(response: Response) {
  return (await response.json()) as { id: string; deleteKey: string };
}

function api(options: Partial<GraphsApiOptions> = {}) {
  const storage = memoryStorage();
  const settings: GraphsApiOptions = { storage, now: () => 1234, ...options };
  const send = (method: string, path: string, init: RequestInit = {}) =>
    handleGraphsRequest(new Request(`${ORIGIN}${path}`, { method, ...init }), settings);

  return {
    storage,
    send,
    create: (body = exampleBody(), headers: Record<string, string> = { 'Content-Type': 'application/json' }) =>
      send('POST', '/api/graphs', { body, headers }),
    open: (id: string) => send('GET', `/api/graphs/${id}`),
    remove: (id: string, key?: string) =>
      send('DELETE', `/api/graphs/${id}`, key === undefined ? {} : { headers: { Authorization: `Bearer ${key}` } }),
  };
}

describe('POST and GET /api/graphs', () => {
  it('saves a graph and gives it back by its ID', async () => {
    const { create, open } = api();
    const body = exampleBody();

    const created = await create(body);
    expect(created.status).toBe(201);
    const { id, deleteKey } = await linkOf(created);
    expect(id).toMatch(/^[A-Za-z0-9]{12}$/);
    expect(typeof deleteKey).toBe('string');

    const opened = await open(id);
    expect(opened.status).toBe(200);
    expect(await opened.json()).toEqual({ ...JSON.parse(body), createdAt: 1234 });
  });
});

describe('the delete key', () => {
  it('deletes the graph, which is then gone', async () => {
    const { create, open, remove } = api();
    const { id, deleteKey } = await linkOf(await create());

    expect((await remove(id, deleteKey)).status).toBe(204);
    expect((await open(id)).status).toBe(404);
  });

  it('is stored only as its SHA-256 hash, which GET never returns', async () => {
    const { create, open, storage } = api();
    const { id, deleteKey } = await linkOf(await create());
    const hash = createHash('sha256').update(deleteKey).digest('hex');

    const stored = (await storage.read(id))!;
    expect(stored).not.toContain(deleteKey);
    expect(stored).toContain(hash);

    const opened = await (await open(id)).text();
    expect(opened).not.toContain(deleteKey);
    expect(opened).not.toContain(hash);
  });

  it('is different for each graph', async () => {
    const { create } = api();
    const first = await linkOf(await create());
    const second = await linkOf(await create());
    expect(first.deleteKey).not.toBe(second.deleteKey);
    expect(first.id).not.toBe(second.id);
  });

  it.each([
    ['a wrong key', 'not-the-key'],
    ['an empty key', ''],
    ['no key', undefined],
  ])('refuses %s with 403 and keeps the graph', async (_case, key) => {
    const { create, open, remove } = api();
    const { id } = await linkOf(await create());

    expect((await remove(id, key)).status).toBe(403);
    expect((await open(id)).status).toBe(200);
  });

  it("refuses another graph's key", async () => {
    const { create, open, remove } = api();
    const first = await linkOf(await create());
    const second = await linkOf(await create());

    expect((await remove(first.id, second.deleteKey)).status).toBe(403);
    expect((await open(first.id)).status).toBe(200);
  });

  it('answers 404 for a graph that is not there', async () => {
    const { remove } = api();
    expect((await remove('AAAAAAAAAAAA', 'key')).status).toBe(404);
  });
});

describe("the owner's key", () => {
  it('deletes any graph', async () => {
    const { create, open, remove } = api({ ownerKey: 'owner-secret' });
    const { id } = await linkOf(await create());

    expect((await remove(id, 'owner-secret')).status).toBe(204);
    expect((await open(id)).status).toBe(404);
  });

  it('is refused where none is set', async () => {
    const { create, remove } = api({ ownerKey: undefined });
    const { id } = await linkOf(await create());
    expect((await remove(id, 'undefined')).status).toBe(403);
  });
});

/** A graph as JSON, which a test changes into one the checks must refuse, so any field can hold anything. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Malformed = Record<string, any>;

describe('what POST /api/graphs refuses', () => {
  /** The example graph, changed by `change`. Node 1 is 1. e4. */
  function changedBody(change: (graph: Malformed) => void): string {
    const graph = JSON.parse(exampleBody());
    change(graph);
    return JSON.stringify(graph);
  }

  /** Storage that counts what is saved in it. */
  function counted() {
    const storage = memoryStorage();
    let saved = 0;
    return {
      storage: { ...storage, create: async (id: string, contents: string) => { saved++; return storage.create(id, contents); } },
      saved: () => saved,
    };
  }

  it.each<[string, string, number]>([
    ['a graph over 1 MB', changedBody((g) => { g.nodes[0].comment = 'x'.repeat(1_000_001); }), 413],
    ['a graph of more than 5,000 nodes, under 1 MB', changedBody((g) => {
      const small = { ...g.nodes[2], comment: '', tags: [], children: [] };
      g.nodes = Array.from({ length: 5001 }, () => small);
    }), 413],
    ['an illegal move', changedBody((g) => { g.nodes[1].move = 'e5'; }), 400],
    ['a field of the wrong type', changedBody((g) => { g.nodes[1].tags = 'Main Line'; }), 400],
    ['an unknown color', changedBody((g) => { g.nodes[1].color = '#000000'; }), 400],
    ['text that is not JSON', '{"version": 1,', 400],
    ['an empty body', '', 400],
  ])('refuses %s', async (_case, body, status) => {
    const { storage, saved } = counted();
    const response = await api({ storage }).create(body);

    expect(response.status).toBe(status);
    expect(await response.json()).toHaveProperty('error');
    expect(saved()).toBe(0);
  });

  it('refuses a body that is not sent as JSON, as a form on another site would', async () => {
    const { storage, saved } = counted();
    const response = await api({ storage }).create(exampleBody(), { 'Content-Type': 'text/plain' });

    expect(response.status).toBe(415);
    expect(saved()).toBe(0);
  });

  it('says a graph of too many nodes is refused for its nodes, not its size', async () => {
    const body = changedBody((g) => {
      const small = { ...g.nodes[2], comment: '', tags: [], children: [] };
      g.nodes = Array.from({ length: 5001 }, () => small);
    });
    expect(new TextEncoder().encode(body).length).toBeLessThan(1_000_000);

    const response = await api().create(body);
    expect(response.status).toBe(413);
    expect(((await response.json()) as { reason: string }).reason).toMatch(/more than 5000 positions/);
  });

  it('says why a graph is refused, without quoting it', async () => {
    const response = await api().create(changedBody((g) => { g.nodes[1].move = 'Kxe8'; }));
    const { reason } = (await response.json()) as { reason: string };
    expect(reason).toMatch(/Node 1/);
    expect(reason).not.toContain('Kxe8');
  });

  it('stores only the fields of the format', async () => {
    const { create, storage } = api();
    const body = changedBody((g) => { g.stashedField = 'stashed-text'; g.nodes[1].stashedNodeField = 'stashed-node-text'; });

    const { id } = await linkOf(await create(body));
    const stored = (await storage.read(id))!;
    expect(stored).not.toContain('stashed');
  });

  it('stores no IP address', async () => {
    const { send, storage } = api();
    const created = await send('POST', '/api/graphs', {
      body: exampleBody(),
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '203.0.113.7', 'X-Real-IP': '203.0.113.7' },
    });
    const { id } = await linkOf(created);
    expect(await storage.read(id)).not.toContain('203.0.113.7');
  });
});

describe('without a store', () => {
  it.each([
    ['POST', '/api/graphs'],
    ['GET', '/api/graphs/AAAAAAAAAAAA'],
    ['DELETE', '/api/graphs/AAAAAAAAAAAA'],
  ])('answers %s with 503, so the app can say sharing is not available', async (method, path) => {
    const { send } = api({ storage: null });
    const init = method === 'POST' ? { body: exampleBody(), headers: { 'Content-Type': 'application/json' } } : {};

    const response = await send(method, path, init);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'not-configured' });
  });
});

describe('IDs', () => {
  it('never overwrites a file: a new graph whose ID is taken gets another one', async () => {
    const storage = memoryStorage();
    const tried: string[] = [];
    const firstTaken = {
      ...storage,
      async create(id: string, contents: string) {
        tried.push(id);
        return tried.length === 1 ? false : storage.create(id, contents);
      },
    };

    const created = await api({ storage: firstTaken }).create();
    expect(created.status).toBe(201);
    const { id } = await linkOf(created);
    expect(tried).toHaveLength(2);
    expect(tried[1]).toBe(id);
    expect(tried[0]).not.toBe(id);
    expect(await storage.read(tried[0])).toBeNull();
  });

  it.each(['abc', 'AAAAAAAAAAA!', 'AAAAAAAAAAAAA', 'AAAAAA-AAAAA'])('answers 404 for %s, which cannot be an ID, without looking it up', async (id) => {
    const storage = memoryStorage();
    let reads = 0;
    const response = await api({ storage: { ...storage, read: async (key) => { reads++; return storage.read(key); } } }).open(id);
    expect(response.status).toBe(404);
    expect(reads).toBe(0);
  });
});

describe('caching', () => {
  it("lets Vercel's CDN keep a graph, tagged with its ID, and browsers check again each time", async () => {
    const { create, open } = api();
    const { id } = await linkOf(await create());

    const opened = await open(id);
    expect(opened.headers.get('Vercel-Cache-Tag')).toBe(`graph-${id}`);
    expect(opened.headers.get('Vercel-CDN-Cache-Control')).toMatch(/max-age=\d+/);
    expect(opened.headers.get('Cache-Control')).toMatch(/max-age=0/);
  });

  it('keeps a 404 on the CDN for a minute at most', async () => {
    const response = await api().open('AAAAAAAAAAAA');
    const maxAge = Number(/max-age=(\d+)/.exec(response.headers.get('Vercel-CDN-Cache-Control') ?? '')?.[1]);
    expect(maxAge).toBeLessThanOrEqual(60);
  });

  it.each(['POST', 'DELETE'])('keeps no copy of the answer to %s', async (method) => {
    const { create, remove } = api();
    const created = await create();
    const { id, deleteKey } = await linkOf(created.clone());
    const response = method === 'POST' ? created : await remove(id, deleteKey);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
  });

  it("purges the graph's tag from the CDN after deleting its file", async () => {
    const events: string[] = [];
    const storage = memoryStorage();
    const { create, remove } = api({
      storage: { ...storage, delete: async (id) => { events.push(`delete ${id}`); await storage.delete(id); } },
      purgeCache: async (tag) => { events.push(`purge ${tag}`); },
    });
    const { id, deleteKey } = await linkOf(await create());

    await remove(id, deleteKey);
    expect(events).toEqual([`delete ${id}`, `purge graph-${id}`]);
  });

  it('purges nothing when the key is wrong', async () => {
    const purged: string[] = [];
    const { create, remove } = api({ purgeCache: async (tag) => { purged.push(tag); } });
    const { id } = await linkOf(await create());

    await remove(id, 'wrong');
    expect(purged).toEqual([]);
  });
});

describe('other requests', () => {
  it.each([
    ['GET', '/api/graphs'],
    ['PUT', '/api/graphs/AAAAAAAAAAAA'],
    ['POST', '/api/graphs/AAAAAAAAAAAA'],
    ['DELETE', '/api/graphs'],
  ])('answers %s %s with 405', async (method, path) => {
    const response = await api().send(method, path);
    expect(response.status).toBe(405);
    expect(response.headers.get('Allow')).toBeTruthy();
  });

  it('answers a path that is not the API with 404', async () => {
    expect((await api().send('GET', '/api/graphs/AAAAAAAAAAAA/extra')).status).toBe(404);
  });

  it('reads the ID from the query, as the rewrite in vercel.json passes it', async () => {
    const { create, send } = api();
    const { id } = await linkOf(await create());
    expect((await send('GET', `/api/graphs?id=${id}`)).status).toBe(200);
  });
});
