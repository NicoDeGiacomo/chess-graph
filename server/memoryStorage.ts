import type { GraphStorage } from './graphsApi.ts';

/**
 * Keeps shared graphs in memory until the process ends. For tests and `npm run dev`, which have no
 * Blob store.
 */
export function memoryStorage(): GraphStorage {
  const files = new Map<string, string>();
  return {
    async create(id, contents) {
      if (files.has(id)) return false;
      files.set(id, contents);
      return true;
    },
    async read(id) {
      return files.get(id) ?? null;
    },
    async delete(id) {
      files.delete(id);
    },
  };
}
