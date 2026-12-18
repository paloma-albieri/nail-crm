import { httpFailure, type HttpFetch, type NormalizedEvent, type SendRequest, type SendResult } from "./types";

/**
 * WhatsApp Cloud API adapter. Webhook: `object = whatsapp_business_account`, `entry[].changes[].value` with
 * `metadata.phone_number_id`, `contacts[]`, `messages[]` and `statuses[]`. Free-form text only inside the 24 h window
 * (templates arrive with automations). Credentials: { accessToken }.
 */
type WaValue = {
  metadata?: { phone_number_id?: string };
  contacts?: { wa_id?: string; profile?: { name?: string } }[];
  messages?: { id?: string; from?: string; timestamp?: string; type?: string; text?: { body?: string } }[];
  statuses?: { id?: string; status?: string; errors?: { code?: number }[] }[];
};

const STATUSES = new Set(["sent", "delivered", "read", "failed"]);

export function normalizeWhatsApp(payload: unknown): NormalizedEvent[] {
  const body = payload as { object?: string; entry?: { changes?: { field?: string; value?: WaValue }[] }[] };
  if (body?.object !== "whatsapp_business_account" || !Array.isArray(body.entry)) return [];
  return body.entry.flatMap((entry) =>
    (entry.changes ?? []).flatMap((change): NormalizedEvent[] => {
      const v = change.value;
      const accountId = v?.metadata?.phone_number_id;
      if (change.field !== "messages" || !v || !accountId) return [];
      const names = new Map((v.contacts ?? []).map((c) => [c.wa_id ?? "", c.profile?.name ?? null]));
      const messages = (v.messages ?? []).flatMap((m): NormalizedEvent[] =>
        m.id && m.from
          ? [
              {
                kind: "message",
                externalEventId: `msg:${m.id}`,
                accountId,
                externalUserId: m.from,
                profileName: names.get(m.from) ?? null,
                providerMessageId: m.id,
                sentAt: new Date(Number(m.timestamp ?? 0) * 1000 || Date.now()).toISOString(),
                contentType: m.type === "text" ? "text" : m.type === "image" ? "image" : "unsupported",
                text: m.type === "text" ? (m.text?.body ?? "") : null,
              },
            ]
          : [],
      );
      const statuses = (v.statuses ?? []).flatMap((s): NormalizedEvent[] =>
        s.id && s.status && STATUSES.has(s.status)
          ? [
              {
                kind: "status",
                externalEventId: `status:${s.id}:${s.status}`,
                accountId,
                providerMessageId: s.id,
                status: s.status as "sent" | "delivered" | "read" | "failed",
                errorCode: s.errors?.[0]?.code !== undefined ? `WA_${s.errors[0].code}` : null,
              },
            ]
          : [],
      );
      return [...messages, ...statuses];
    }),
  );
}

export async function sendWhatsApp(
  req: SendRequest,
  apiVersion: string,
  fetcher: HttpFetch = fetch,
): Promise<SendResult> {
  const token = req.credentials.accessToken;
  if (!token) return { ok: false, code: "WA_CREDENTIALS_MISSING", retryable: false };
  const res = await fetcher(`https://graph.facebook.com/${apiVersion}/${encodeURIComponent(req.accountId)}/messages`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: req.to,
      ...(req.template
        ? {
            type: "template",
            template: {
              name: req.template.name,
              language: { code: req.template.language },
              components: req.template.params.length
                ? [{ type: "body", parameters: req.template.params.map((text) => ({ type: "text", text })) }]
                : [],
            },
          }
        : { type: "text", text: { body: req.text.slice(0, 4096) } }),
    }),
  });
  if (!res.ok) return httpFailure(res, "WA");
  const data = (await res.json().catch(() => ({}))) as { messages?: { id?: string }[] };
  const id = data.messages?.[0]?.id;
  return id ? { ok: true, providerMessageId: id } : { ok: false, code: "WA_NO_MESSAGE_ID", retryable: false };
}
