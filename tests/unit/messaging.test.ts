import { createHmac, randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  normalizeInstagram,
  normalizeLine,
  normalizeWhatsApp,
  sendInstagram,
  sendLine,
  sendWhatsApp,
  verifyLineSignature,
  verifyMetaSignature,
  type HttpFetch,
} from "@/integrations/messaging";
import { decryptCredentials, encryptCredentials, parseKey } from "@/lib/crypto/credentials";
import { evaluateMessagingPolicy, type PolicyInput } from "@/modules/messaging/domain/policy";

/** Contract tests with anonymised fixtures shaped like the providers' documented examples (no real tokens). */
const NOW = new Date("2026-12-17T03:00:00Z");
const inOneHour = new Date(NOW.getTime() + 3_600_000);
const anHourAgo = new Date(NOW.getTime() - 3_600_000);

const base: PolicyInput = {
  channel: "whatsapp",
  purpose: "reply",
  connectionStatus: "connected",
  windowExpiresAt: inOneHour,
  now: NOW,
  optedOut: false,
  marketingConsent: false,
  quotaRemaining: null,
};

describe("messaging policy engine (T-MSG policy matrix)", () => {
  it("blocks anything on a channel that is not connected", () => {
    for (const status of ["pending", "degraded", "disconnected", "revoked"] as const) {
      expect(evaluateMessagingPolicy({ ...base, connectionStatus: status })).toEqual({
        allowed: false,
        reason: "CHANNEL_NOT_CONNECTED",
      });
    }
  });
  it("WhatsApp: free-form inside the window, template outside, never a free-form reply after it", () => {
    expect(evaluateMessagingPolicy(base)).toEqual({ allowed: true, mode: "free_form" });
    expect(evaluateMessagingPolicy({ ...base, windowExpiresAt: anHourAgo })).toEqual({
      allowed: false,
      reason: "WINDOW_CLOSED",
    });
    expect(
      evaluateMessagingPolicy({
        ...base,
        windowExpiresAt: null,
        purpose: "transactional_proactive",
        templateAvailable: true,
      }),
    ).toEqual({ allowed: true, mode: "template" });
    expect(evaluateMessagingPolicy({ ...base, windowExpiresAt: null, purpose: "transactional_proactive" })).toEqual({
      allowed: false,
      reason: "TEMPLATE_REQUIRED",
    });
  });
  it("Instagram: replies only inside the window, nothing proactive outside it", () => {
    const ig = { ...base, channel: "instagram" as const };
    expect(evaluateMessagingPolicy(ig)).toEqual({ allowed: true, mode: "free_form" });
    expect(evaluateMessagingPolicy({ ...ig, windowExpiresAt: anHourAgo })).toEqual({
      allowed: false,
      reason: "WINDOW_CLOSED",
    });
    expect(
      evaluateMessagingPolicy({ ...ig, windowExpiresAt: null, purpose: "followup", templateAvailable: true }),
    ).toEqual({ allowed: false, reason: "NO_PROACTIVE_ON_CHANNEL" });
  });
  it("LINE: push allowed regardless of window, blocked when the quota is used up", () => {
    const line = { ...base, channel: "line" as const, windowExpiresAt: null };
    expect(evaluateMessagingPolicy(line)).toEqual({ allowed: true, mode: "push" });
    expect(evaluateMessagingPolicy({ ...line, quotaRemaining: 0 })).toEqual({
      allowed: false,
      reason: "QUOTA_EXCEEDED",
    });
  });
  it("opt-out and marketing consent win over everything else", () => {
    expect(evaluateMessagingPolicy({ ...base, optedOut: true })).toEqual({ allowed: false, reason: "OPTED_OUT" });
    expect(evaluateMessagingPolicy({ ...base, purpose: "marketing" })).toEqual({
      allowed: false,
      reason: "CONSENT_REQUIRED",
    });
    expect(evaluateMessagingPolicy({ ...base, purpose: "marketing", marketingConsent: true }).allowed).toBe(true);
  });
});

describe("webhook signatures", () => {
  const body = JSON.stringify({ object: "whatsapp_business_account", text: "olá 日本 💅" });
  it("Meta: sha256=<hex> over the raw body with the app secret", () => {
    const sig = `sha256=${createHmac("sha256", "app-secret").update(body).digest("hex")}`;
    expect(verifyMetaSignature(body, sig, "app-secret")).toBe(true);
    expect(verifyMetaSignature(body, sig, "other-secret")).toBe(false);
    expect(verifyMetaSignature(`${body} `, sig, "app-secret")).toBe(false);
    expect(verifyMetaSignature(body, null, "app-secret")).toBe(false);
    expect(verifyMetaSignature(body, sig.slice(7), "app-secret")).toBe(false);
  });
  it("LINE: base64 HMAC-SHA256 with the channel secret", () => {
    const sig = createHmac("sha256", "channel-secret").update(body).digest("base64");
    expect(verifyLineSignature(body, sig, "channel-secret")).toBe(true);
    expect(verifyLineSignature(body, sig, "wrong")).toBe(false);
    expect(verifyLineSignature(body, null, "channel-secret")).toBe(false);
  });
});

describe("normalisers", () => {
  it("LINE: text, image, follow; ignores events without a user source", () => {
    const events = normalizeLine({
      destination: "Ubot",
      events: [
        {
          type: "message",
          webhookEventId: "E1",
          timestamp: 1_700_000_000_000,
          source: { type: "user", userId: "U1" },
          message: { id: "M1", type: "text", text: "oi" },
        },
        {
          type: "message",
          webhookEventId: "E2",
          timestamp: 1_700_000_000_000,
          source: { type: "user", userId: "U1" },
          message: { id: "M2", type: "image" },
        },
        { type: "follow", webhookEventId: "E3", source: { type: "user", userId: "U2" } },
        {
          type: "message",
          webhookEventId: "E4",
          source: { type: "group", groupId: "G" },
          message: { id: "M4", type: "text", text: "x" },
        },
      ],
    });
    expect(events.map((e) => e.kind)).toEqual(["message", "message", "follow"]);
    expect(events[0]).toMatchObject({
      accountId: "Ubot",
      externalUserId: "U1",
      providerMessageId: "M1",
      text: "oi",
      contentType: "text",
    });
    expect(events[1]).toMatchObject({ contentType: "image", text: null });
    expect(normalizeLine({ destination: "Ubot", events: [] })).toEqual([]);
  });

  it("WhatsApp: messages with profile names and statuses, several entries in one webhook", () => {
    const value = (phone: string) => ({
      messaging_product: "whatsapp",
      metadata: { display_phone_number: "15550000000", phone_number_id: phone },
      contacts: [{ profile: { name: "Ana" }, wa_id: "5511900000000" }],
      messages: [
        { from: "5511900000000", id: `wamid.${phone}`, timestamp: "1700000000", type: "text", text: { body: "Oi!" } },
      ],
      statuses: [{ id: "wamid.out", status: "failed", recipient_id: "5511900000000", errors: [{ code: 131047 }] }],
    });
    const events = normalizeWhatsApp({
      object: "whatsapp_business_account",
      entry: [
        { id: "WABA1", changes: [{ field: "messages", value: value("PN1") }] },
        { id: "WABA2", changes: [{ field: "messages", value: value("PN2") }] },
      ],
    });
    expect(events).toHaveLength(4);
    expect(events[0]).toMatchObject({ kind: "message", accountId: "PN1", profileName: "Ana", text: "Oi!" });
    expect(events[1]).toMatchObject({ kind: "status", status: "failed", errorCode: "WA_131047" });
    expect(normalizeWhatsApp({ object: "page", entry: [] })).toEqual([]);
  });

  it("Instagram: ignores echoes of our own messages", () => {
    const events = normalizeInstagram({
      object: "instagram",
      entry: [
        {
          id: "IG1",
          time: 1,
          messaging: [
            {
              sender: { id: "S1" },
              recipient: { id: "IG1" },
              timestamp: 1_700_000_000_000,
              message: { mid: "m1", text: "oi" },
            },
            {
              sender: { id: "IG1" },
              recipient: { id: "S1" },
              timestamp: 1,
              message: { mid: "m2", text: "eco", is_echo: true },
            },
          ],
        },
      ],
    });
    expect(events).toEqual([
      expect.objectContaining({ kind: "message", accountId: "IG1", externalUserId: "S1", text: "oi" }),
    ]);
  });
});

describe("send adapters (no network: injected fetch)", () => {
  const req = {
    accountId: "PN1",
    credentials: { accessToken: "t", channelAccessToken: "t" },
    to: "U1",
    text: "olá",
    idempotencyKey: "6f1c2a7e-8f61-4b8e-9d2b-3d8d2c1f0a11",
  };
  const fetchReturning =
    (status: number, body: unknown, headers: Record<string, string> = {}): HttpFetch =>
    async () =>
      new Response(JSON.stringify(body), { status, headers });

  it("maps success responses to provider message ids", async () => {
    expect(await sendWhatsApp(req, "v26.0", fetchReturning(200, { messages: [{ id: "wamid.1" }] }))).toEqual({
      ok: true,
      providerMessageId: "wamid.1",
    });
    expect(await sendInstagram(req, "v26.0", fetchReturning(200, { message_id: "mid.1" }))).toEqual({
      ok: true,
      providerMessageId: "mid.1",
    });
    expect(await sendLine(req, fetchReturning(200, { sentMessages: [{ id: "L1" }] }))).toEqual({
      ok: true,
      providerMessageId: "L1",
    });
  });
  it("429/5xx are retryable, other 4xx are not", async () => {
    expect(await sendWhatsApp(req, "v26.0", fetchReturning(429, {}, { "retry-after": "30" }))).toMatchObject({
      ok: false,
      retryable: true,
      retryAfterSeconds: 30,
    });
    expect(await sendLine(req, fetchReturning(503, {}))).toMatchObject({
      ok: false,
      retryable: true,
      code: "LINE_HTTP_503",
    });
    expect(await sendWhatsApp(req, "v26.0", fetchReturning(400, { error: { code: 131047 } }))).toEqual({
      ok: false,
      retryable: false,
      code: "WA_HTTP_400_131047",
    });
  });
  it("LINE 409 means the retry key was already accepted (idempotent push)", async () => {
    let headers: Headers | undefined;
    const r = await sendLine(req, async (_u, init) => {
      headers = new Headers(init.headers);
      return new Response("{}", { status: 409 });
    });
    expect(r.ok).toBe(true);
    expect(headers?.get("x-line-retry-key")).toBe(req.idempotencyKey);
  });
  it("Instagram text over 1000 bytes is refused before any request", async () => {
    let called = false;
    const r = await sendInstagram({ ...req, text: "あ".repeat(400) }, "v26.0", async () => {
      called = true;
      return new Response("{}");
    });
    expect(r).toEqual({ ok: false, code: "IG_TEXT_TOO_LONG", retryable: false });
    expect(called).toBe(false);
  });
});

describe("credentials encryption (ADR-0008)", () => {
  const key = parseKey(randomBytes(32).toString("base64"), "k1");
  it("round-trips and never stores plaintext", () => {
    const sealed = encryptCredentials({ channelAccessToken: "secret-token-123" }, key);
    expect(sealed.ciphertext).not.toContain(Buffer.from("secret-token-123").toString("hex"));
    expect(decryptCredentials(sealed.ciphertext, "k1", [key])).toEqual({ channelAccessToken: "secret-token-123" });
  });
  it("rejects tampering, a wrong key or a wrong key id", () => {
    const sealed = encryptCredentials({ a: "b" }, key);
    const tampered = sealed.ciphertext.slice(0, -2) + (sealed.ciphertext.endsWith("0") ? "1" : "0");
    expect(() => decryptCredentials(tampered, "k1", [key])).toThrow();
    const other = parseKey(randomBytes(32).toString("base64"), "k1");
    expect(() => decryptCredentials(sealed.ciphertext, "k1", [other])).toThrow();
    expect(() => decryptCredentials(sealed.ciphertext, "k2", [key])).toThrow();
  });
  it("requires a 32-byte key", () => {
    expect(() => parseKey(Buffer.from("short").toString("base64"), "x")).toThrow();
  });
});
