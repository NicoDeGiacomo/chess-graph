import { del, get, put } from '@vercel/blob';
import type { GraphStorage } from './graphsApi.ts';

/**
 * Keeps shared graphs in a private Vercel Blob store, as `<folder>/<id>.json`. The SDK finds the
 * store from the environment variables that connecting it to the project adds.
 */
export function blobStorage(folder: string): GraphStorage {
  const path = (id: string) => `${folder}/${id}.json`;

  const read = async (id: string): Promise<string | null> => {
    // Not from the Blob CDN, which can serve a deleted file for up to a minute, and Vercel's CDN
    // would then keep that copy
    const result = await get(path(id), { access: 'private', useCache: false });
    if (result === null || result.statusCode !== 200 || result.stream === null) return null;
    return new Response(result.stream).text();
  };

  return {
    async create(id, contents) {
      try {
        await put(path(id), contents, {
          access: 'private',
          contentType: 'application/json',
          addRandomSuffix: false,
          allowOverwrite: false,
        });
        return true;
      } catch (err) {
        // The store refuses to overwrite a file, with an error that doesn't say so by its type
        if ((await read(id)) !== null) return false;
        throw err;
      }
    },
    read,
    async delete(id) {
      await del(path(id));
    },
  };
}
