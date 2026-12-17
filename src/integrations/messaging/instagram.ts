import { httpFailure, type HttpFetch, type NormalizedEvent, type SendRequest, type SendResult } from "./types";

/**
 * Instagram API with Instagram Login adapter. Webhook: `object = instagram`, `entry[].id` (professional account),
 * `entry[].messaging[]` with `sender.id` (IGSID), `message.mid`, `message.text`; echoes of our own sends are ignored.
 * Only replies inside the 24 h window; text ≤ 1000 bytes. Credentials: { accessToken }.
 * The payload shape must be re-checked against a real test app before go-live (contract fixtures).
 */
type IgMessaging = {
  sender?: { id?: string };
  recipient?: { id?: string };
  timestamp?: number;
  message?: { mid?: string; text?: string; is_echo?: boolean; attachments?: { type?: string }[] };
};

export function normalizeInstagram(payload: unknown): NormalizedEvent[] {
  const body = payload as { object?: string; entry?: { id?: string; messaging?: IgMessaging[] }[] };
  if (body?.object !== "instagram" || !Array.isArray(body.entry)) return [];
  return body.entry.flatMap((entry) =>
    (entry.messaging ?? []).flatMap((m): NormalizedEvent[] => {
      const accountId = entry.id;
      const mid = m.message?.mid;
      if (!accountId || !mid || !m.sender?.id || m.message?.is_echo || m.sender.id === accountId) return [];
      const image = m.message?.attachments?.some((a) => a.type === "image");
      return [
        {
          kind: "message",
          externalEventId: `msg:${mid}`,
          accountId,
          externalUserId: m.sender.id,
          profileName: null,
          providerMessageId: mid,
          sentAt: new Date(m.timestamp ?? Date.now()).toISOString(),
          contentType: m.message?.text !== undefined ? "text" : image ? "image" : "unsupported",
          text: m.message?.text ?? null,
        },
      ];
    }),
  );
}

export async function sendInstagram(
  req: SendRequest,
  apiVersion: string,
  fetcher: HttpFetch = fetch,
): Promise<SendResult> {
  const token = req.credentials.accessToken;
  if (!token) return { ok: false, code: "IG_CREDENTIALS_MISSING", retryable: false };
  if (Buffer.byteLength(req.text, "utf8") > 1000) return { ok: false, code: "IG_TEXT_TOO_LONG", retryable: false };
  const res = await fetcher(`https://graph.instagram.com/${apiVersion}/me/messages`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({ recipient: { id: req.to }, message: { text: req.text } }),
  });
  if (!res.ok) return httpFailure(res, "IG");
  const data = (await res.json().catch(() => ({}))) as { message_id?: string };
  return data.message_id
    ? { ok: true, providerMessageId: data.message_id }
    : { ok: false, code: "IG_NO_MESSAGE_ID", retryable: false };
}
