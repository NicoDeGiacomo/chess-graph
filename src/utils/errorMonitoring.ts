import * as Sentry from '@sentry/react';

/**
 * A shared graph's ID opens it, so it is as private as the graph. This replaces it with [id] in
 * an address, a whole one or a path: the page /g/<id> and the API's /api/graphs/<id>.
 */
export function redactSharedGraphIds(url: string): string {
  return url
    .replace(/(\/g|\/api\/graphs)\/[^/?#]+/gi, '$1/[id]')
    .replace(/([?&]id=)[^&#]*/gi, '$1[id]');
}

/**
 * Starts Sentry error reporting. Stays fully dormant (no network calls) without
 * a DSN, so local dev is unaffected. Errors only: no session replay, no IP address.
 * The privacy page describes what a report contains, so keep the two in step.
 */
export function initErrorMonitoring(dsn: string | undefined) {
  if (!dsn) return;
  Sentry.init({
    dsn,
    environment: import.meta.env.MODE,
    integrations: [
      // Click breadcrumbs carry aria-labels, which include tag names, and
      // console breadcrumbs carry import errors, which quote the user's file.
      Sentry.breadcrumbsIntegration({ dom: false, console: false }),
    ],
    // Sentry records the pages moved between and the addresses requested, but never request
    // headers or bodies, so the delete key and the graph itself stay out already
    beforeBreadcrumb(breadcrumb) {
      const data = breadcrumb.data;
      if (!data) return breadcrumb;
      const redacted = { ...data };
      for (const field of ['from', 'to', 'url']) {
        if (typeof redacted[field] === 'string') redacted[field] = redactSharedGraphIds(redacted[field]);
      }
      return { ...breadcrumb, data: redacted };
    },
    beforeSend(event) {
      const request = event.request;
      if (!request) return event;
      const headers = request.headers && Object.fromEntries(
        Object.entries(request.headers).map(([name, value]) => [name, redactSharedGraphIds(value)]),
      );
      return {
        ...event,
        request: { ...request, url: request.url && redactSharedGraphIds(request.url), headers },
      };
    },
  });
}
