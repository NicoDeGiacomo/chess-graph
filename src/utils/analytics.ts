import { matchPath } from 'react-router';
import type { BeforeSendEvent } from '@vercel/analytics/react';

/**
 * Reports every repertoire page to Vercel Analytics as `/repertoire/[id]`, as
 * the privacy page says. The referrer policy in index.html keeps the ID out of
 * the request headers too.
 */
export function redactRepertoireId(event: BeforeSendEvent): BeforeSendEvent {
  const { origin, pathname } = new URL(event.url);
  // matchPath accepts the same variants as the route in App.tsx (casing, trailing slash)
  if (!matchPath('/repertoire/:id', pathname)) return event;
  return { ...event, url: `${origin}/repertoire/[id]` };
}
