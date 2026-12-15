import * as Sentry from '@sentry/react';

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
  });
}
