import { createHmac, randomBytes } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import type * as Pipeline from "@/modules/messaging/application/pipeline";
import type * as Webhooks from "@/modules/messaging/application/webhooks";
import { serviceClient, signedInUser } from "./helpers";

/**
 * Messaging pipeline against the real local Supabase: signed webhook → webhook_events → worker → identity resolution →
 * conversation; manual reply → outbound job → adapter (fake HTTP) → delivery status. T-MSG-01..05, T-INB-01.
 */
process.env.CREDENTIALS_ENCRYPTION_KEY = randomBytes(32).toString("base64");
process.env.CREDENTIALS_ENCRYPTION_KEY_ID = "it-1";
process.env.META_APP_SECRET = "it-meta-app-secret";
process.env.MESSAGING_SANDBOX_ENABLED = "true";

type User = Awaited<ReturnType<typeof signedInUser>>;
type Mod = typeof Webhooks & typeof Pipeline;
let m: Mod;
let a: User;
let b: User;
let wsA: string;
let lineConn: string;
const CHANNEL_SECRET = "line-channel-secret-it-0001";
const TOKEN = "line-access-token-it-000000000001";
const BOT = `Ubot${Date.now()}`;

function lineBody(eventId: string, messageId: string, text: string) {
  return JSON.stringify({
    destination: BOT,
    events: [
      {
        type: "message",
        mode: "active",
        timestamp: Date.now(),
        webhookEventId: eventId,
        source: { type: "user", userId: "U-it-client" },
        replyToken: "rt",
        message: { id: messageId, type: "text", text },
      },
    ],
  });
}
const sign = (raw: string) => createHmac("sha256", CHANNEL_SECRET).update(raw).digest("base64");

beforeAll(async () => {
  m = {
    ...(await import("@/modules/messaging/application/webhooks")),
    ...(await import("@/modules/messaging/application/pipeline")),
  };
  const { sealCredentials } = await import("@/modules/messaging/application/credentials");
  [a, b] = await Promise.all([signedInUser("msg-a"), signedInUser("msg-b")]);
  const ra = await a.client.rpc("create_workspace", {
    p_name: "Studio Msg A",
    p_country_code: "JP",
    p_locale: "ja-JP",
    p_currency: "JPY",
    p_timezone: "Asia/Tokyo",
  });
  const rb = await b.client.rpc("create_workspace", {
    p_name: "Studio Msg B",
    p_country_code: "BR",
    p_locale: "pt-BR",
    p_currency: "BRL",
    p_timezone: "America/Sao_Paulo",
  });
  expect(ra.error).toBeNull();
  expect(rb.error).toBeNull();
  wsA = ra.data!;
  const sealed = sealCredentials({ channelSecret: CHANNEL_SECRET, channelAccessToken: TOKEN });
  const ins = await serviceClient()
    .from("channel_connections")
    .insert({
      workspace_id: wsA,
      channel: "line",
      status: "connected",
      external_account_id: BOT,
      credentials_ciphertext: sealed.ciphertext,
      credentials_key_id: sealed.keyId,
    })
    .select("id")
    .single();
  expect(ins.error).toBeNull();
  lineConn = ins.data!.id;
});

describe("inbound webhook → conversation", () => {
  it("rejects a bad signature without storing anything", async () => {
    const raw = lineBody(`E-bad-${Date.now()}`, "M-bad", "forged");
    const outcome = await m.handleLineWebhook(lineConn, raw, sign(raw).replace(/.$/, "x"));
    expect(outcome).toEqual({ status: 401, stored: 0 });
    const audit = await serviceClient()
      .from("audit_logs")
      .select("id")
      .eq("workspace_id", wsA)
      .eq("action", "security.webhook_rejected");
    expect(audit.data!.length).toBeGreaterThan(0);
  });

  it("stores, deduplicates and processes a signed event into a conversation", async () => {
    const raw = lineBody(`E-${Date.now()}`, `M-${Date.now()}`, "予約できますか？");
    expect(await m.handleLineWebhook(lineConn, raw, sign(raw))).toEqual({ status: 200, stored: 1 });
    expect(await m.handleLineWebhook(lineConn, raw, sign(raw))).toEqual({ status: 200, stored: 0 });
    const r = await m.processWebhookEvents(serviceClient());
    expect(r.failed).toBe(0);
    const convs = await a.client.from("conversations").select("id, channel, unread_count").eq("workspace_id", wsA);
    expect(convs.data).toEqual([expect.objectContaining({ channel: "line", unread_count: 1 })]);
    const msgs = await a.client.from("messages").select("body").eq("conversation_id", convs.data![0]!.id);
    expect(msgs.data!.map((x) => x.body)).toEqual(["予約できますか？"]);
    expect((await b.client.from("conversations").select("id").eq("workspace_id", wsA)).data).toEqual([]);
  });
});

describe("outbound job → adapter → status", () => {
  it("sends with the decrypted token and an idempotent retry key, then marks the message sent", async () => {
    const conv = (await a.client.from("conversations").select("id").eq("workspace_id", wsA).single()).data!;
    const key = crypto.randomUUID();
    const sent = await a.client.rpc("send_manual_message", {
      p_conversation_id: conv.id,
      p_body: "空いています！",
      p_idempotency_key: key,
    });
    expect(sent.error).toBeNull();
    const calls: { url: string; auth: string | null; retry: string | null; body: string }[] = [];
    const r = await m.processOutboundJobs(serviceClient(), "it", {
      fetcher: async (url, init) => {
        const h = new Headers(init.headers);
        calls.push({ url, auth: h.get("authorization"), retry: h.get("x-line-retry-key"), body: String(init.body) });
        return new Response(JSON.stringify({ sentMessages: [{ id: "L-out-1" }] }), { status: 200 });
      },
    });
    expect(r).toEqual({ sent: 1, failed: 0 });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      url: "https://api.line.me/v2/bot/message/push",
      auth: `Bearer ${TOKEN}`,
      retry: key,
    });
    expect(JSON.parse(calls[0]!.body)).toEqual({
      to: "U-it-client",
      messages: [{ type: "text", text: "空いています！" }],
    });
    const msg = await a.client
      .from("messages")
      .select("delivery_status, provider_message_id")
      .eq("id", sent.data!.id)
      .single();
    expect(msg.data).toEqual({ delivery_status: "sent", provider_message_id: "L-out-1" });
  });

  it("a non-retryable provider error dead-letters the job and fails the message", async () => {
    const conv = (await a.client.from("conversations").select("id").eq("workspace_id", wsA).single()).data!;
    const sent = await a.client.rpc("send_manual_message", {
      p_conversation_id: conv.id,
      p_body: "テスト",
      p_idempotency_key: crypto.randomUUID(),
    });
    const r = await m.processOutboundJobs(serviceClient(), "it", {
      fetcher: async () => new Response(JSON.stringify({ message: "bad" }), { status: 400 }),
    });
    expect(r).toEqual({ sent: 0, failed: 1 });
    const msg = await a.client.from("messages").select("delivery_status, error_code").eq("id", sent.data!.id).single();
    expect(msg.data).toEqual({ delivery_status: "failed", error_code: "LINE_HTTP_400" });
  });
});

describe("Meta webhook entry point", () => {
  it("verifies X-Hub-Signature-256 before storing", async () => {
    const raw = JSON.stringify({ object: "whatsapp_business_account", entry: [] });
    const good = `sha256=${createHmac("sha256", "it-meta-app-secret").update(raw).digest("hex")}`;
    expect(await m.handleWhatsAppWebhook(raw, good)).toEqual({ status: 200, stored: 0 });
    expect((await m.handleWhatsAppWebhook(raw, "sha256=00")).status).toBe(401);
  });
});
