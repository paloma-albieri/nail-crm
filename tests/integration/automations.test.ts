import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type * as Runner from "@/modules/automations/application/runner";
import { serviceClient, signedInUser } from "./helpers";

/**
 * Automations against the real local Supabase (docs/AUTOMATION_ENGINE.md §8): booking → confirmation queued on the
 * client's conversation in her language; reminders at their time; cancellation notice; Instagram outside the window
 * skipped; WhatsApp outside the window needs an approved template (then sent as a template).
 */
process.env.MESSAGING_SANDBOX_ENABLED = "true";

type User = Awaited<ReturnType<typeof signedInUser>>;
let runner: typeof Runner;
let a: User;
let wsA: string;
let svc: string;
let sandboxConn: string;
let igConn: string;
let waConn: string;
const db = () => serviceClient();
const TZ = "America/Sao_Paulo";

function daysAheadAt(days: number, hour: number): string {
  const key = new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(Date.now() + days * 86_400_000));
  return new Date(`${key}T${String(hour).padStart(2, "0")}:00:00-03:00`).toISOString();
}

let seq = 0;
async function inbound(connectionId: string, user: string, name: string) {
  const r = await db().rpc("ingest_inbound_message", {
    p_connection_id: connectionId,
    p_external_user_id: user,
    p_profile_name: name,
    p_provider_message_id: `it-auto-${Date.now()}-${++seq}`,
    p_sent_at: new Date().toISOString(),
    p_content_type: "text",
    p_body: "Oi",
  });
  expect(r.error).toBeNull();
  const m = await db().from("messages").select("conversation_id").eq("id", r.data!).single();
  const c = await db().from("conversations").select("id, client_id").eq("id", m.data!.conversation_id).single();
  return { conversationId: c.data!.id, clientId: c.data!.client_id };
}

async function book(clientId: string, startAt: string, key: string) {
  const r = await a.client.rpc("book_appointment", {
    p_workspace_id: wsA,
    p_client_id: clientId,
    p_service_ids: [svc],
    p_addon_ids: [],
    p_start_at: startAt,
    p_idempotency_key: `${key}-${Date.now()}`,
    p_override: true,
  });
  expect(r.error).toBeNull();
  return r.data!;
}

const run = () => runner.processNotificationJobs(db(), "it-auto");

async function jobOf(appointmentId: string, ruleKey: string) {
  const r = await db()
    .from("notification_jobs")
    .select("*")
    .eq("appointment_id", appointmentId)
    .eq("rule_key", ruleKey as never)
    .order("run_at")
    .limit(1)
    .single();
  return r.data!;
}

async function makeDue(jobId: string) {
  const now = Date.now();
  await db()
    .from("notification_jobs")
    .update({ run_at: new Date(now - 1000).toISOString(), not_after: new Date(now + 3_600_000).toISOString() })
    .eq("id", jobId);
}

beforeAll(async () => {
  runner = await import("@/modules/automations/application/runner");
  // Jobs left pending by other suites would be claimed here too: settle them first (local test database only).
  await db().from("notification_jobs").update({ status: "cancelled" }).in("status", ["scheduled", "failed"]);
  a = await signedInUser("auto-a");
  const ws = await a.client.rpc("create_workspace", {
    p_name: "Studio Auto",
    p_country_code: "BR",
    p_locale: "pt-BR",
    p_currency: "BRL",
    p_timezone: TZ,
  });
  expect(ws.error).toBeNull();
  wsA = ws.data!;
  const s = await a.client
    .from("services")
    .insert({
      workspace_id: wsA,
      name: { "pt-BR": "Gel", "ja-JP": "ジェル" },
      price_minor: 12000,
      currency: "BRL",
      duration_minutes: 60,
    })
    .select("id")
    .single();
  expect(s.error).toBeNull();
  svc = s.data!.id;
  const stamp = Date.now();
  const conns = await db()
    .from("channel_connections")
    .insert([
      { workspace_id: wsA, channel: "sandbox", status: "connected", external_account_id: `sbx-auto-${stamp}` },
      { workspace_id: wsA, channel: "instagram", status: "connected", external_account_id: `ig-auto-${stamp}` },
      { workspace_id: wsA, channel: "whatsapp", status: "connected", external_account_id: `wa-auto-${stamp}` },
    ])
    .select("id, channel");
  expect(conns.error).toBeNull();
  sandboxConn = conns.data!.find((c) => c.channel === "sandbox")!.id;
  igConn = conns.data!.find((c) => c.channel === "instagram")!.id;
  waConn = conns.data!.find((c) => c.channel === "whatsapp")!.id;
});

// Other suites run the global outbound worker: leave no queued sends behind.
afterAll(async () => {
  await db()
    .from("outbound_message_jobs")
    .update({ status: "cancelled" })
    .like("idempotency_key", "notif:%")
    .in("status", ["scheduled", "failed"]);
  await db().from("notification_jobs").update({ status: "cancelled" }).in("status", ["scheduled", "failed"]);
});

describe("sandbox client", () => {
  let conv: string;
  let client: string;
  let appt: string;

  beforeAll(async () => {
    ({ conversationId: conv, clientId: client } = await inbound(sandboxConn, "u-ana", "Ana"));
  });

  it("sends the confirmation in the client's language right after booking", async () => {
    appt = (await book(client, daysAheadAt(3, 14), "auto-confirm")).id;
    expect((await run()).produced).toBeGreaterThanOrEqual(1);
    const job = await jobOf(appt, "appointment_confirmation");
    expect(job.status).toBe("sent");
    expect(job.channel).toBe("sandbox");
    const msg = await db().from("messages").select("*").eq("id", job.message_id!).single();
    expect(msg.data!.author_type).toBe("system");
    expect(msg.data!.conversation_id).toBe(conv);
    expect(msg.data!.body).toContain("Olá, Ana! Seu horário no Studio Auto está confirmado");
    expect(msg.data!.body).toContain("14:00 (Gel)");
    const out = await db().from("outbound_message_jobs").select("id").eq("idempotency_key", `notif:${job.id}`);
    expect(out.data).toHaveLength(1);
    const log = await db()
      .from("automation_execution_logs")
      .select("outcome, channel")
      .eq("notification_job_id", job.id);
    expect(log.data).toEqual([{ outcome: "sent", channel: "sandbox" }]);
  });

  it("sends a reminder when it is due, using the workspace's custom text", async () => {
    expect(
      (
        await a.client.rpc("save_message_template", {
          p_workspace_id: wsA,
          p_key: "appointment_reminder",
          p_locale: "pt-BR",
          p_body: "Até breve, {client_name}: {time}.",
        })
      ).error,
    ).toBeNull();
    const job = await jobOf(appt, "appointment_reminder");
    expect(job.status).toBe("scheduled");
    await makeDue(job.id);
    await run();
    const after = await db().from("notification_jobs").select("status, message_id").eq("id", job.id).single();
    expect(after.data!.status).toBe("sent");
    const msg = await db().from("messages").select("body").eq("id", after.data!.message_id!).single();
    expect(msg.data!.body).toBe("Até breve, Ana: 14:00.");
  });

  it("cancelling cancels pending reminders and notifies the client", async () => {
    const appointment = await db().from("appointments").select("version").eq("id", appt).single();
    const r = await a.client.rpc("transition_appointment", {
      p_appointment_id: appt,
      p_to: "cancelled",
      p_expected_version: appointment.data!.version,
    });
    expect(r.error).toBeNull();
    const pending = await db()
      .from("notification_jobs")
      .select("rule_key, status")
      .eq("appointment_id", appt)
      .eq("rule_key", "appointment_reminder");
    expect(pending.data!.every((j) => j.status !== "scheduled")).toBe(true);
    await run();
    const job = await jobOf(appt, "appointment_cancelled");
    expect(job.status).toBe("sent");
    const msg = await db().from("messages").select("body").eq("id", job.message_id!).single();
    expect(msg.data!.body).toContain("foi cancelado");
  });
});

describe("channel rules", () => {
  it("Instagram outside the 24 h window: skipped, never sent", async () => {
    const { conversationId, clientId } = await inbound(igConn, "ig-bia", "Bia");
    await db()
      .from("conversations")
      .update({ service_window_expires_at: new Date(Date.now() - 60_000).toISOString() })
      .eq("id", conversationId);
    const appt = (await book(clientId, daysAheadAt(4, 10), "auto-ig")).id;
    await run();
    const job = await jobOf(appt, "appointment_confirmation");
    expect(job.status).toBe("skipped");
    expect(job.skip_reason).toBe("no_proactive_on_channel");
    const msgs = await db()
      .from("messages")
      .select("id")
      .eq("conversation_id", conversationId)
      .eq("direction", "outbound");
    expect(msgs.data).toHaveLength(0);
  });

  it("WhatsApp outside the window: needs an approved template, then goes as a template", async () => {
    const { conversationId, clientId } = await inbound(waConn, "5511911112222", "Carla");
    await db()
      .from("conversations")
      .update({ service_window_expires_at: new Date(Date.now() - 60_000).toISOString() })
      .eq("id", conversationId);
    const appt = (await book(clientId, daysAheadAt(5, 11), "auto-wa")).id;
    await run();
    const first = await jobOf(appt, "appointment_confirmation");
    expect(first.status).toBe("skipped");
    expect(first.skip_reason).toBe("template_not_approved");

    // Meta approval is synced by the service role (never by the professional).
    expect(
      (
        await db().from("message_templates").upsert(
          {
            workspace_id: wsA,
            key: "appointment_reminder",
            locale: "pt-BR",
            body: "Olá, {client_name}! Lembrete: {date}, às {time}.",
            whatsapp_template_name: "lembrete_horario",
            whatsapp_language: "pt_BR",
            provider_status: "approved",
          },
          { onConflict: "workspace_id,key,locale" },
        )
      ).error,
    ).toBeNull();
    const reminder = await jobOf(appt, "appointment_reminder");
    await makeDue(reminder.id);
    await run();
    const after = await db().from("notification_jobs").select("status, message_id").eq("id", reminder.id).single();
    expect(after.data!.status).toBe("sent");
    const msg = await db()
      .from("messages")
      .select("content_type, media, body")
      .eq("id", after.data!.message_id!)
      .single();
    expect(msg.data!.content_type).toBe("template");
    const tpl = (msg.data!.media as { template: { name: string; params: string[] } }).template;
    expect(tpl.name).toBe("lembrete_horario");
    expect(tpl.params[0]).toBe("Carla");
    expect(tpl.params[2]).toBe("11:00");
  });
});
