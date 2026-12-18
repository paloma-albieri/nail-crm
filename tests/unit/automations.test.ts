import { describe, expect, it } from "vitest";
import { sendWhatsApp, type HttpFetch } from "@/integrations/messaging";
import { chooseChannel, type Candidate } from "@/modules/automations/domain/channel";
import { renderTemplate, unknownVariables, variablesInOrder } from "@/modules/automations/domain/render";
import { AUTOMATION_KEYS, validateTiming } from "@/modules/automations/domain/rules";
import { defaultTemplate, templateValues } from "@/modules/automations/domain/templates";
import { automationRuleSchema, messageTemplateSchema, toHours, toTiming } from "@/modules/automations/schemas";
import { evaluateMessagingPolicy } from "@/modules/messaging/domain/policy";

const NOW = new Date("2026-12-18T09:00:00Z");
const later = (h: number) => new Date(NOW.getTime() + h * 3600_000).toISOString();
const cand = (over: Partial<Candidate>): Candidate => ({
  conversationId: "c-" + (over.channel ?? "sandbox"),
  channel: "sandbox",
  connectionStatus: "connected",
  windowExpiresAt: null,
  optedOut: false,
  ...over,
});

describe("timing rules (same as the database check)", () => {
  it("accepts the defaults and rejects bad timings", () => {
    expect(validateTiming("appointment_reminder", { offsets_minutes: [1440, 120] })).toBeNull();
    expect(validateTiming("appointment_reminder", { offsets_minutes: [] })).toBe("invalidTiming");
    expect(validateTiming("appointment_reminder", { offsets_minutes: [10] })).toBe("invalidTiming");
    expect(validateTiming("appointment_reminder", { offsets_minutes: [60, 60] })).toBe("invalidTiming");
    expect(validateTiming("appointment_reminder", { offsets_minutes: [60, 120, 180, 240] })).toBe("invalidTiming");
    expect(validateTiming("attendance_confirmation", { offset_minutes: 1440 })).toBeNull();
    expect(validateTiming("post_appointment_followup", { delay_minutes: 30 })).toBe("invalidTiming");
    expect(validateTiming("appointment_confirmation", {})).toBeNull();
    expect(validateTiming("appointment_confirmation", { delay_minutes: 60 })).toBe("invalidTiming");
  });

  it("converts hour fields to minutes and back", () => {
    expect(toTiming("appointment_reminder", ["24", "2", ""])).toEqual({ offsets_minutes: [1440, 120] });
    expect(toHours("appointment_reminder", { offsets_minutes: [1440, 120] })).toEqual(["24", "2", ""]);
    expect(toTiming("post_appointment_followup", ["48"])).toEqual({ delay_minutes: 2880 });
    expect(toHours("maintenance_reminder", {})).toEqual([]);
  });

  it("form schemas survive the client → server round trip", () => {
    const rule = automationRuleSchema.parse({
      key: "appointment_reminder",
      enabled: true,
      hours: ["24", "2", ""],
      expectedVersion: 1,
    });
    expect(automationRuleSchema.parse(rule)).toEqual(rule);
    expect(
      automationRuleSchema.safeParse({
        key: "appointment_reminder",
        enabled: true,
        hours: ["2", "2"],
        expectedVersion: 1,
      }).success,
    ).toBe(false);
    const tpl = messageTemplateSchema.parse({
      key: "appointment_reminder",
      locale: "pt-BR",
      body: " Oi {client_name} ",
    });
    expect(tpl.body).toBe("Oi {client_name}");
    expect(messageTemplateSchema.parse(tpl)).toEqual(tpl);
    expect(
      messageTemplateSchema.safeParse({ key: "appointment_reminder", locale: "pt-BR", body: "{cpf}" }).success,
    ).toBe(false);
  });
});

describe("templates", () => {
  it("every default text exists in both locales and uses only documented variables", () => {
    for (const key of AUTOMATION_KEYS)
      for (const locale of ["pt-BR", "ja-JP"] as const) {
        const body = defaultTemplate(key, locale);
        expect(body.length).toBeGreaterThan(10);
        expect(unknownVariables(body)).toEqual([]);
      }
    expect(unknownVariables("Oi {client_name}, {phone}")).toEqual(["phone"]);
  });

  it("renders in the client's locale and the workspace timezone", () => {
    const startAt = new Date("2026-12-20T17:30:00Z");
    const pt = templateValues({
      locale: "pt-BR",
      timezone: "America/Sao_Paulo",
      clientName: " Ana ",
      businessName: "Studio A",
      startAt,
      services: [{ "pt-BR": "Gel", "ja-JP": "ジェル" }, { "ja-JP": "オフ" }],
    });
    expect(pt.time).toBe("14:30");
    expect(pt.date).toContain("20/12");
    expect(pt.service_list).toBe("Gel, オフ");
    expect(pt.client_name).toBe("Ana");
    expect(renderTemplate(defaultTemplate("appointment_reminder", "pt-BR"), pt)).toContain("Olá, Ana! Lembrete");

    const ja = templateValues({
      locale: "ja-JP",
      timezone: "Asia/Tokyo",
      clientName: "花子",
      businessName: "Nail Tokyo",
      startAt,
      services: [{ "pt-BR": "Gel", "ja-JP": "ジェル" }, { "ja-JP": "オフ" }],
    });
    expect(ja.time).toBe("02:30");
    expect(ja.date).toContain("12月21日");
    expect(ja.service_list).toBe("ジェル、オフ");
    expect(renderTemplate(defaultTemplate("appointment_confirmation", "ja-JP"), ja)).toMatch(/^花子様\n/);
  });

  it("keeps unknown braces as typed and lists variables in order", () => {
    const values = { client_name: "A", service_list: "", date: "", time: "", business_name: "B", reschedule_hint: "" };
    expect(renderTemplate("{business_name} {x} {client_name}", values)).toBe("B {x} A");
    expect(variablesInOrder("{date} {time} {date}")).toEqual(["date", "time", "date"]);
  });
});

describe("channel choice (Messaging Policy Engine)", () => {
  const base = { marketingConsent: false, whatsappTemplateApproved: false, now: NOW };

  it("falls back from a closed Instagram window to LINE", () => {
    const choice = chooseChannel(evaluateMessagingPolicy, {
      ...base,
      key: "appointment_reminder",
      candidates: [
        cand({ channel: "instagram", windowExpiresAt: later(-1) }),
        cand({ channel: "line", conversationId: "c-line" }),
      ],
    });
    expect(choice).toEqual({ ok: true, conversationId: "c-line", channel: "line", mode: "push" });
  });

  it("reports the most recent conversation's reason when nothing is allowed", () => {
    expect(
      chooseChannel(evaluateMessagingPolicy, {
        ...base,
        key: "appointment_reminder",
        candidates: [cand({ channel: "instagram", windowExpiresAt: null })],
      }),
    ).toEqual({ ok: false, reason: "no_proactive_on_channel", channel: "instagram" });
    expect(chooseChannel(evaluateMessagingPolicy, { ...base, key: "appointment_reminder", candidates: [] })).toEqual({
      ok: false,
      reason: "no_channel",
      channel: null,
    });
  });

  it("WhatsApp outside the window needs an approved template", () => {
    const wa = [cand({ channel: "whatsapp", windowExpiresAt: later(-2) })];
    expect(
      chooseChannel(evaluateMessagingPolicy, { ...base, key: "appointment_reminder", candidates: wa }),
    ).toMatchObject({
      ok: false,
      reason: "template_required",
    });
    expect(
      chooseChannel(evaluateMessagingPolicy, {
        ...base,
        whatsappTemplateApproved: true,
        key: "appointment_reminder",
        candidates: wa,
      }),
    ).toMatchObject({ ok: true, mode: "template" });
    expect(
      chooseChannel(evaluateMessagingPolicy, {
        ...base,
        key: "appointment_reminder",
        candidates: [cand({ channel: "whatsapp", windowExpiresAt: later(3) })],
      }),
    ).toMatchObject({ ok: true, mode: "free_form" });
  });

  it("maintenance is marketing (needs consent) and opt-outs are respected", () => {
    expect(
      chooseChannel(evaluateMessagingPolicy, { ...base, key: "maintenance_reminder", candidates: [cand({})] }),
    ).toMatchObject({ ok: false, reason: "consent_required" });
    expect(
      chooseChannel(evaluateMessagingPolicy, {
        ...base,
        key: "appointment_reminder",
        candidates: [cand({ channel: "line", optedOut: true })],
      }),
    ).toMatchObject({ ok: false, reason: "opted_out" });
  });
});

describe("WhatsApp template send (contract, injected fetch)", () => {
  it("sends a template with body parameters in order", async () => {
    let body: Record<string, unknown> = {};
    const fetcher: HttpFetch = async (_url, init) => {
      body = JSON.parse(String(init.body)) as Record<string, unknown>;
      return new Response(JSON.stringify({ messages: [{ id: "wamid.t1" }] }), { status: 200 });
    };
    const res = await sendWhatsApp(
      {
        accountId: "123",
        credentials: { accessToken: "x".repeat(24) },
        to: "5511900000000",
        text: "Olá, Ana!",
        idempotencyKey: "notif:abc",
        template: { name: "lembrete_horario", language: "pt_BR", params: ["Ana", "sexta-feira, 20/12", "14:30"] },
      },
      "v26.0",
      fetcher,
    );
    expect(res).toEqual({ ok: true, providerMessageId: "wamid.t1" });
    expect(body).toMatchObject({
      type: "template",
      template: {
        name: "lembrete_horario",
        language: { code: "pt_BR" },
        components: [
          {
            type: "body",
            parameters: [
              { type: "text", text: "Ana" },
              { type: "text", text: "sexta-feira, 20/12" },
              { type: "text", text: "14:30" },
            ],
          },
        ],
      },
    });
    expect(body).not.toHaveProperty("text");
  });
});
