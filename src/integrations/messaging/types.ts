/**
 * Messaging provider contract (docs/MESSAGING_INTEGRATIONS.md §1). Adapters are pure translators between provider
 * payloads and these normalised shapes; they never touch the database and never log message bodies or tokens.
 */
export type Channel = "whatsapp" | "instagram" | "line" | "sandbox";

export type NormalizedEvent =
  | {
      kind: "message";
      externalEventId: string;
      accountId: string;
      externalUserId: string;
      profileName: string | null;
      providerMessageId: string;
      sentAt: string;
      contentType: "text" | "image" | "unsupported";
      text: string | null;
    }
  | {
      kind: "status";
      externalEventId: string;
      accountId: string;
      providerMessageId: string;
      status: "sent" | "delivered" | "read" | "failed";
      errorCode: string | null;
    }
  | { kind: "follow" | "unfollow"; externalEventId: string; accountId: string; externalUserId: string };

export type SendRequest = {
  accountId: string;
  credentials: Record<string, string>;
  to: string;
  text: string;
  idempotencyKey: string;
  /** WhatsApp only: an approved template (outside the 24 h window). Params follow the template's {{1}}, {{2}}… order. */
  template?: { name: string; language: string; params: string[] } | undefined;
};

export type SendResult =
  { ok: true; providerMessageId: string } | { ok: false; code: string; retryable: boolean; retryAfterSeconds?: number };

export type HttpFetch = (url: string, init: RequestInit) => Promise<Response>;

/** Maps an HTTP failure to a stable code. 429 and 5xx are retryable; other 4xx are not. */
export async function httpFailure(res: Response, prefix: string): Promise<SendResult> {
  const retryAfter = Number(res.headers.get("retry-after"));
  let providerCode = "";
  try {
    const body = (await res.json()) as { error?: { code?: number | string } };
    if (body?.error?.code !== undefined) providerCode = `_${String(body.error.code).slice(0, 20)}`;
  } catch {
    // Body is not JSON; the HTTP status is enough.
  }
  return {
    ok: false,
    code: `${prefix}_HTTP_${res.status}${providerCode}`,
    retryable: res.status === 429 || res.status >= 500,
    ...(Number.isFinite(retryAfter) && retryAfter > 0 ? { retryAfterSeconds: retryAfter } : {}),
  };
}
