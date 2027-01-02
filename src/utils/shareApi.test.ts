import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ShareRequestError,
  createSharedGraph,
  deleteSharedGraph,
  fetchSharedGraph,
  type ShareFailure,
} from './shareApi.ts';

/** Answers every request with `response`, as the server would. */
function serverAnswers(response: Response | Error) {
  vi.stubGlobal('fetch', vi.fn(async () => {
    if (response instanceof Error) throw response;
    return response.clone();
  }));
}

async function failureOf(request: Promise<unknown>): Promise<ShareFailure | 'none'> {
  try {
    await request;
    return 'none';
  } catch (err) {
    if (err instanceof ShareRequestError) return err.failure;
    throw err;
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('what a failed request is reported as', () => {
  it.each<[string, Response | Error, ShareFailure]>([
    ['no connection', new TypeError('Failed to fetch'), 'offline'],
    ['400', new Response('{"error":"invalid"}', { status: 400 }), 'invalid'],
    ['403', new Response('{"error":"wrong-key"}', { status: 403 }), 'wrong-key'],
    ['404', new Response('{"error":"not-found"}', { status: 404 }), 'not-found'],
    ['413', new Response('{"error":"too-big"}', { status: 413 }), 'too-big'],
    ['429 from the firewall, with no JSON', new Response('Too Many Requests', { status: 429 }), 'rate-limited'],
    ['503 without a store', new Response('{"error":"not-configured"}', { status: 503 }), 'not-configured'],
    ['503 for another reason', new Response('Service Unavailable', { status: 503 }), 'server'],
    ['500', new Response('', { status: 500 }), 'server'],
    ['200 with a body that is not JSON', new Response('<!doctype html>', { status: 200 }), 'server'],
  ])('%s', async (_case, response, failure) => {
    serverAnswers(response);
    expect(await failureOf(fetchSharedGraph('AbCdEf123456'))).toBe(failure);
  });

  it('refuses an upload answered with something other than an ID and a key', async () => {
    serverAnswers(new Response('{"unexpected":true}', { status: 201 }));
    expect(await failureOf(createSharedGraph('{}'))).toBe('server');
  });
});

describe('deleteSharedGraph', () => {
  it('counts a graph that is already gone as deleted', async () => {
    serverAnswers(new Response('{"error":"not-found"}', { status: 404 }));
    expect(await failureOf(deleteSharedGraph('AbCdEf123456', 'key'))).toBe('none');
  });

  it('fails for a wrong key', async () => {
    serverAnswers(new Response('{"error":"wrong-key"}', { status: 403 }));
    expect(await failureOf(deleteSharedGraph('AbCdEf123456', 'key'))).toBe('wrong-key');
  });

  it('sends the key in a header, and not in the address', async () => {
    serverAnswers(new Response(null, { status: 204 }));
    await deleteSharedGraph('AbCdEf123456', 'the-key');

    const [url, init] = vi.mocked(fetch).mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/graphs/AbCdEf123456');
    expect(init.headers).toEqual({ Authorization: 'Bearer the-key' });
  });
});
