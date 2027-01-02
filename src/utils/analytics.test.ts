import { describe, it, expect } from 'vitest';
import { redactIds } from './analytics.ts';

const ID = '52ef705c-3f0e-4c58-9b1c-0d7a5c1b2e11';

function reportedUrl(url: string) {
  return redactIds({ type: 'pageview', url }).url;
}

describe('redactIds', () => {
  it('reports a repertoire page without its ID', () => {
    expect(reportedUrl(`https://www.chessgraph.net/repertoire/${ID}`)).toBe(
      'https://www.chessgraph.net/repertoire/[id]',
    );
  });

  it.each([
    ['a trailing slash', `/repertoire/${ID}/`],
    ['different casing', `/Repertoire/${ID}`],
    ['a query string', `/repertoire/${ID}?from=${ID}`],
    ['a hash', `/repertoire/${ID}#${ID}`],
  ])('removes the ID from a repertoire URL with %s', (_case, path) => {
    expect(reportedUrl(`https://www.chessgraph.net${path}`)).toBe(
      'https://www.chessgraph.net/repertoire/[id]',
    );
  });

  it.each([
    ['', '/g/AbCdEf123456'],
    ['a trailing slash', '/g/AbCdEf123456/'],
    ['different casing', '/G/AbCdEf123456'],
    ['a query string', '/g/AbCdEf123456?from=AbCdEf123456'],
    ['a hash', '/g/AbCdEf123456#AbCdEf123456'],
  ])('reports a shared graph as /g/[id], also with %s', (_case, path) => {
    expect(reportedUrl(`https://www.chessgraph.net${path}`)).toBe('https://www.chessgraph.net/g/[id]');
  });

  it.each(['/', '/features', '/features#pgn-import', '/repertoires', '/privacy', '/?ref=hackernews'])(
    'reports %s unchanged',
    (path) => {
      const url = `https://www.chessgraph.net${path}`;
      expect(reportedUrl(url)).toBe(url);
    },
  );

  it('keeps the event type', () => {
    expect(
      redactIds({ type: 'event', url: `https://www.chessgraph.net/repertoire/${ID}` }),
    ).toEqual({ type: 'event', url: 'https://www.chessgraph.net/repertoire/[id]' });
  });
});
