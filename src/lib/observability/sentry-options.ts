import { scrubEvent } from "./scrub";

/**
 * Shared Sentry options. Sentry is a data processor (approved by the product owner 2026-12-17); it stays disabled
 * unless a DSN is configured, never sends default PII, and every event passes the privacy filter.
 */
export function sentryOptions(dsn: string | undefined) {
  return {
    ...(dsn ? { dsn } : {}),
    enabled: Boolean(dsn),
    environment: process.env.NEXT_PUBLIC_APP_ENV ?? process.env.APP_ENV ?? "development",
    sendDefaultPii: false,
    tracesSampleRate: 0.1,
    beforeSend: scrubEvent,
    beforeSendTransaction: scrubEvent,
  };
}
