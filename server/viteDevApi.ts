import type { IncomingMessage, ServerResponse } from 'node:http';
import { Readable } from 'node:stream';
import type { Plugin } from 'vite';
import { handleGraphsRequest } from './graphsApi.ts';
import { memoryStorage } from './memoryStorage.ts';

/**
 * Serves `/api/graphs` from `npm run dev` and `npm run preview`, with the graphs kept in memory
 * until the server stops. The end-to-end tests share graphs through it, with no Vercel account.
 */
export function sharedGraphsDevApi(): Plugin {
  const storage = memoryStorage();

  const handle = async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    if (!/^\/api\/graphs(?:[/?]|$)/.test(req.url ?? '')) {
      next();
      return;
    }
    try {
      const response = await handleGraphsRequest(toRequest(req), {
        storage,
        ownerKey: process.env.SHARED_GRAPHS_OWNER_KEY,
      });
      res.statusCode = response.status;
      response.headers.forEach((value, key) => res.setHeader(key, value));
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch (err) {
      console.error(err);
      res.statusCode = 500;
      res.end();
    }
  };

  return {
    name: 'shared-graphs-dev-api',
    configureServer(server) {
      server.middlewares.use(handle);
    },
    configurePreviewServer(server) {
      server.middlewares.use(handle);
    },
  };
}

function toRequest(req: IncomingMessage): Request {
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(', ') : value);
  }
  const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
  return new Request(new URL(req.url!, `http://${req.headers.host ?? 'localhost'}`), {
    method: req.method,
    headers,
    body: hasBody ? (Readable.toWeb(req) as ReadableStream<Uint8Array>) : undefined,
    // Node needs this to send a body from a stream
    duplex: 'half',
  } as RequestInit);
}
