import { httpFailure, type HttpFetch, type NormalizedEvent, type SendRequest, type SendResult } from "./types";

/**
 * LINE Messaging API adapter. Webhook: `{ destination, events[] }`, each event with `webhookEventId`.
 * Sends use push messages (they count against the professional's monthly quota); `X-Line-Retry-Key` makes a
 * retried push idempotent. Credentials: { channelSecret, channelAccessToken }.
 */
const API = "https://api.line.me/v2/bot/message/push";

type LineEvent = {
  type: string;
  webhookEventId?: string;
  timestamp?: number;
  source?: { type?: string; userId?: string };
  message?: { id?: string; type?: string; text?: string };
};

export function normalizeLine(payload: unknown): NormalizedEvent[] {
  const body = payload as { destination?: string; events?: LineEvent[] };
  const accountId = body?.destination ?? "";
  if (!accountId || !Array.isArray(body.events)) return [];
  return body.events.flatMap((e): NormalizedEvent[] => {
    const userId = e.source?.type === "user" ? e.source.userId : undefined;
    if (!e.webhookEventId || !userId) return [];
    if (e.type === "message" && e.message?.id) {
      const isText = e.message.type === "text";
      return [
        {
          kind: "message",
          externalEventId: e.webhookEventId,
          accountId,
          externalUserId: userId,
          profileName: null,
          providerMessageId: e.message.id,
          sentAt: new Date(e.timestamp ?? Date.now()).toISOString(),
          contentType: isText ? "text" : e.message.type === "image" ? "image" : "unsupported",
          text: isText ? (e.message.text ?? "") : null,
        },
      ];
    }
    if (e.type === "follow" || e.type === "unfollow") {
      return [{ kind: e.type, externalEventId: e.webhookEventId, accountId, externalUserId: userId }];
    }
    return [];
  });
}

export async function sendLine(req: SendRequest, fetcher: HttpFetch = fetch): Promise<SendResult> {
  const token = req.credentials.channelAccessToken;
  if (!token) return { ok: false, code: "LINE_CREDENTIALS_MISSING", retryable: false };
  const res = await fetcher(API, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${token}`,
      "x-line-retry-key": req.idempotencyKey,
    },
    body: JSON.stringify({ to: req.to, messages: [{ type: "text", text: req.text.slice(0, 5000) }] }),
  });
  // 409 = this retry key was already accepted: the message went out on an earlier attempt.
  if (res.status === 409) return { ok: true, providerMessageId: `line-retry:${req.idempotencyKey}` };
  if (!res.ok) return httpFailure(res, "LINE");
  const data = (await res.json().catch(() => ({}))) as { sentMessages?: { id?: string }[] };
  return { ok: true, providerMessageId: data.sentMessages?.[0]?.id ?? `line:${req.idempotencyKey}` };
}
