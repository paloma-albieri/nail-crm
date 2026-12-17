import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "@/lib/observability/sentry-options";

/** Server/edge error reporting (no-op without SENTRY_DSN). */
export async function register() {
  Sentry.init(sentryOptions(process.env.SENTRY_DSN));
  // Background job runners that join the messaging worker tick (Node runtime only).
  if (process.env.NEXT_RUNTIME === "nodejs") await import("@/modules/ai/register");
}

export const onRequestError = Sentry.captureRequestError;
