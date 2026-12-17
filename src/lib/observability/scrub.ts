import type { Event } from "@sentry/nextjs";

/**
 * Privacy filter for error reports (docs/SECURITY.md, docs/PRIVACY.md). Runs in `beforeSend` on every runtime.
 * Error reports must never carry cookies, auth headers, request bodies, query strings (auth links contain
 * token_hash), e-mail addresses, phone numbers or client messages.
 */
const SENSITIVE_KEY = /pass|token|secret|key|auth|cookie|session|email|phone|body|content|message_text|note/i;
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const LONG_DIGITS = /\+?\d[\d\s-]{7,}\d/g;

export function scrubText(value: string): string {
  return value.replace(EMAIL, "[email]").replace(LONG_DIGITS, "[number]");
}

function stripQuery(url: string): string {
  const i = url.indexOf("?");
  return i === -1 ? url : `${url.slice(0, i)}?[filtered]`;
}

function scrubRecord(record: Record<string, unknown> | undefined): Record<string, unknown> | undefined {
  if (!record) return record;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(record)) {
    if (SENSITIVE_KEY.test(k)) out[k] = "[REDACTED]";
    else if (typeof v === "string") out[k] = scrubText(v);
    else if (v && typeof v === "object" && !Array.isArray(v)) out[k] = scrubRecord(v as Record<string, unknown>);
    else out[k] = v;
  }
  return out;
}

export function scrubEvent<T extends Event>(event: T): T {
  if (event.request) {
    const { url } = event.request;
    event.request = {
      ...(url ? { url: stripQuery(url) } : {}),
      ...(event.request.method ? { method: event.request.method } : {}),
    };
  }
  if (event.user) event.user = event.user.id ? { id: String(event.user.id) } : {};
  if (event.message) event.message = scrubText(event.message);
  for (const ex of event.exception?.values ?? []) {
    if (ex.value) ex.value = scrubText(ex.value);
  }
  if (event.extra) event.extra = scrubRecord(event.extra) ?? {};
  for (const b of event.breadcrumbs ?? []) {
    if (b.message) b.message = scrubText(b.message);
    if (b.data) {
      const data: Record<string, unknown> = { ...b.data };
      for (const k of ["url", "to", "from"]) if (typeof data[k] === "string") data[k] = stripQuery(data[k] as string);
      b.data = scrubRecord(data) ?? {};
    }
  }
  return event;
}
