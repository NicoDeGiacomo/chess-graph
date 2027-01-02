import { beforeEach, describe, expect, it, vi } from 'vitest';
import { del, get, put, type GetBlobResult } from '@vercel/blob';
import { blobStorage } from './blobStorage.ts';

// The Blob store is a service outside this code, so the SDK that calls it is replaced
vi.mock('@vercel/blob', () => ({ put: vi.fn(), get: vi.fn(), del: vi.fn() }));

/** What get() answers for a file with these contents. */
function found(contents: string): GetBlobResult {
  return {
    statusCode: 200,
    stream: new Response(contents).body!,
    headers: new Headers(),
    blob: {} as GetBlobResult['blob'],
  } as GetBlobResult;
}

const storage = blobStorage('shared-graphs/preview');

beforeEach(() => {
  vi.mocked(put).mockReset();
  vi.mocked(get).mockReset();
  vi.mocked(del).mockReset();
});

describe('blobStorage', () => {
  it('saves a new file in its folder, privately, and never over another', async () => {
    vi.mocked(put).mockResolvedValue({} as Awaited<ReturnType<typeof put>>);

    expect(await storage.create('AbCdEf123456', '{"a":1}')).toBe(true);
    expect(put).toHaveBeenCalledWith('shared-graphs/preview/AbCdEf123456.json', '{"a":1}', {
      access: 'private',
      contentType: 'application/json',
      addRandomSuffix: false,
      allowOverwrite: false,
    });
  });

  it('says an ID is taken when the store refuses to overwrite its file', async () => {
    vi.mocked(put).mockRejectedValue(new Error('This blob already exists'));
    vi.mocked(get).mockResolvedValue(found('{"earlier":true}'));

    expect(await storage.create('AbCdEf123456', '{"a":1}')).toBe(false);
  });

  it('passes on any other failure to save', async () => {
    const failure = new Error('Store suspended');
    vi.mocked(put).mockRejectedValue(failure);
    vi.mocked(get).mockResolvedValue(null);

    await expect(storage.create('AbCdEf123456', '{"a":1}')).rejects.toBe(failure);
  });

  it('reads a file from the store itself, not from the Blob CDN', async () => {
    vi.mocked(get).mockResolvedValue(found('{"name":"Najdorf"}'));

    expect(await storage.read('AbCdEf123456')).toBe('{"name":"Najdorf"}');
    expect(get).toHaveBeenCalledWith('shared-graphs/preview/AbCdEf123456.json', { access: 'private', useCache: false });
  });

  it('reads nothing for a file that is not there', async () => {
    vi.mocked(get).mockResolvedValue(null);
    expect(await storage.read('AbCdEf123456')).toBeNull();
  });

  it('deletes the file in its folder', async () => {
    await storage.delete('AbCdEf123456');
    expect(del).toHaveBeenCalledWith('shared-graphs/preview/AbCdEf123456.json');
  });
});
