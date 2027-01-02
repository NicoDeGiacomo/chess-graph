// @vitest-environment jsdom
import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import * as Sentry from '@sentry/react';
import { initErrorMonitoring } from './errorMonitoring.ts';

const fetchMock = vi.fn(async () => new Response('{}', { status: 200 }));

/** Everything sent to Sentry so far, one string per request. */
function sentBodies(): string[] {
  return (fetchMock.mock.calls as unknown as [string, RequestInit?][]).map(([, init]) => {
    const body = init?.body as string | Uint8Array | undefined;
    if (body === undefined) return '';
    return typeof body === 'string' ? body : new TextDecoder().decode(body);
  });
}

/** Reports an error and returns the request that carried it, raw and parsed. */
async function reportError(message: string) {
  Sentry.captureException(new Error(message));
  await Sentry.flush();
  const raw = sentBodies().find((body) => body.includes(message));
  if (!raw) throw new Error(`No report was sent for "${message}"`);
  // An envelope is JSON lines: envelope header, item header, event
  const [, , event] = raw.split('\n').map((line) => JSON.parse(line));
  const categories = ((event.breadcrumbs ?? []) as Sentry.Breadcrumb[]).map((b) => b.category);
  return { raw, event, categories };
}

beforeAll(() => {
  vi.stubGlobal('fetch', fetchMock);
  // Must be in place before Sentry wraps the console, or it would hide console breadcrumbs
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

beforeEach(() => {
  fetchMock.mockClear();
});

afterAll(async () => {
  await Sentry.close();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('initErrorMonitoring without a DSN', () => {
  it('sends nothing when an error is reported', async () => {
    initErrorMonitoring(undefined);
    Sentry.captureException(new Error('boom'));
    await Sentry.flush();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('initErrorMonitoring with a DSN', () => {
  beforeAll(() => {
    initErrorMonitoring('https://public@o0.ingest.sentry.io/1');
  });

  beforeEach(() => {
    Sentry.getIsolationScope().clearBreadcrumbs();
  });

  it('leaves clicked elements out of error reports', async () => {
    const button = document.createElement('button');
    button.setAttribute('aria-label', 'Remove tag: beat Bob');
    document.body.appendChild(button);
    button.click();
    button.remove();

    const { raw, categories } = await reportError('error after a click');

    expect(raw).not.toContain('beat Bob');
    expect(categories).not.toContain('ui.click');
  });

  it('leaves console output out of error reports', async () => {
    try {
      JSON.parse('beat Bob with the Najdorf');
    } catch (err) {
      console.error('Import failed:', err);
    }

    const { raw, categories } = await reportError('error after a failed import');

    expect(raw).not.toContain('beat Bob');
    expect(categories).not.toContain('console');
  });

  it('keeps navigation in error reports', async () => {
    history.pushState(null, '', '/features');

    const { categories } = await reportError('error after navigating');

    expect(categories).toContain('navigation');
  });

  it('tells Sentry not to record the IP address', async () => {
    const { event } = await reportError('error with no IP address');

    expect(event.sdk.settings.infer_ip).toBe('never');
  });

  describe('shared links', () => {
    const LINK_ID = 'AbCdEf123456';
    const DELETE_KEY = 'secret-delete-key';

    it("leaves a link's ID out of the page address", async () => {
      history.pushState(null, '', `/g/${LINK_ID}`);

      const { raw, event } = await reportError('error on a shared page');

      expect(raw).not.toContain(LINK_ID);
      expect(event.request.url).toMatch(/\/g\/\[id\]$/);
    });

    it("leaves a link's ID out of the pages moved between", async () => {
      history.pushState(null, '', `/g/${LINK_ID}`);
      history.pushState(null, '', '/features');
      history.pushState(null, '', `/g/${LINK_ID}`);

      const { raw, event } = await reportError('error after leaving a shared page');

      expect(raw).not.toContain(LINK_ID);
      const moves = (event.breadcrumbs as Sentry.Breadcrumb[]).filter((b) => b.category === 'navigation');
      expect(moves.map((b) => b.data)).toContainEqual({ from: '/g/[id]', to: '/features' });
    });

    it("leaves a link's ID, its delete key and the graph out of the requests the app made", async () => {
      await fetch('/api/graphs', { method: 'POST', body: JSON.stringify({ name: 'Najdorf secrets' }) });
      await fetch(`/api/graphs/${LINK_ID}`);
      await fetch(`/api/graphs/${LINK_ID}`, { method: 'DELETE', headers: { Authorization: `Bearer ${DELETE_KEY}` } });

      const { raw, event } = await reportError('error after requests for shared graphs');

      expect(raw).not.toContain(LINK_ID);
      expect(raw).not.toContain(DELETE_KEY);
      expect(raw).not.toContain('Najdorf');
      const requests = (event.breadcrumbs as Sentry.Breadcrumb[]).filter((b) => b.category === 'fetch');
      expect(requests.map((b) => b.data?.url)).toContain('/api/graphs/[id]');
    });
  });

  it('sends nothing until an error is reported', async () => {
    history.pushState(null, '', '/repertoires');
    await Sentry.flush();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
