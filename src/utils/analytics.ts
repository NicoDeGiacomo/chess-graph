import { matchPath } from 'react-router';
import type { BeforeSendEvent } from '@vercel/analytics/react';

/** The pages whose address holds a private ID, and how Vercel Analytics counts each of them. */
const PAGES_WITH_IDS = ['/repertoire/:id', '/g/:id'];

/**
 * Reports every repertoire page to Vercel Analytics as `/repertoire/[id]`, and every shared graph
 * as `/g/[id]`, as the privacy page says. The referrer policy in index.html keeps the IDs out of
 * the request headers too.
 */
export function redactIds(event: BeforeSendEvent): BeforeSendEvent {
  const { origin, pathname } = new URL(event.url);
  // matchPath accepts the same variants as the routes in App.tsx (casing, trailing slash)
  const page = PAGES_WITH_IDS.find((pattern) => matchPath(pattern, pathname));
  if (!page) return event;
  return { ...event, url: `${origin}${page.replace(':id', '[id]')}` };
}
