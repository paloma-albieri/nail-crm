import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { AiToolCall } from "@/integrations/ai";
import { logger } from "@/lib/logger";
import { formatMoney, type Currency } from "@/lib/money";
import { formatDateKey, formatInstant, formatTimeOfDay, zonedDateKey } from "@/lib/time";
import { getAvailableSlots, schedulingErrorCode } from "@/modules/scheduling";
import { pickLocalized } from "@/modules/services";
import { getAvailabilityRules, getBusinessSettings } from "@/modules/workspaces";
import type { Database, Json } from "@/types/database";
import { extractPrices, extractTimes, moneyKey, type Evidence } from "../domain/guard";
import { mentionsHealth } from "../domain/handoff";
import { resolveAiPermission, type AutonomyMode, type BusinessGate, type Permission } from "../domain/permissions";
import { redactArguments, TOOL_ACTION, TOOL_ARGS, type ToolName } from "../domain/tools";

type Db = SupabaseClient<Database>;
const log = logger.child({ module: "ai.tools" });

/**
 * Tool executor (docs/AI_ARCHITECTURE.md §7). Order for every call: known tool → Zod arguments → server permission →
 * business rules (database) → typed result. Workspace and client come from the run, never from arguments.
 * Playground runs read real catalogue/availability but simulate every write.
 */
export type RunContext = {
  db: Db;
  runId: string;
  playground: boolean;
  workspace: { id: string; name: string; timezone: string; currency: Currency; locale: "pt-BR" | "ja-JP" };
  /** Client of the live conversation; null in the playground. */
  clientId: string | null;
  locale: "pt-BR" | "ja-JP";
  mode: AutonomyMode;
  permissions: Record<string, unknown>;
  gate: BusinessGate;
  evidence: Evidence;
  now: Date;
};

export type ToolOutcome = {
  output: Record<string, unknown>;
  decision: "executed" | "denied" | "needs_approval" | "failed";
  resultCode: string | null;
  /** Set when the tool hands the conversation to the professional. */
  handoff: string | null;
};

const err = (code: string, decision: ToolOutcome["decision"] = "failed"): ToolOutcome => ({
  output: { kind: "error", code },
  decision,
  resultCode: code,
  handoff: null,
});
const ok = (output: Record<string, unknown>, decision: ToolOutcome["decision"] = "executed"): ToolOutcome => ({
  output,
  decision,
  resultCode: null,
  handoff: null,
});

/** The slot/settings readers only use the workspace id and time zone. */
const wsRef = (ctx: RunContext) =>
  ({ workspace: { ...ctx.workspace, slug: "", countryCode: "JP", status: "active" } }) as const;

const WEEKDAYS: Record<"pt-BR" | "ja-JP", string[]> = {
  "pt-BR": ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"],
  "ja-JP": ["日", "月", "火", "水", "木", "金", "土"],
};

function slotLabel(ctx: RunContext, startAt: string): { time: string; label: string } {
  const time = formatTimeOfDay(startAt, "en-GB", ctx.workspace.timezone);
  const date = formatInstant(startAt, { locale: ctx.locale, timeZone: ctx.workspace.timezone, dateStyle: "medium" });
  return { time, label: `${date} ${time}` };
}

function price(ctx: RunContext, amountMinor: number | null): string | null {
  if (amountMinor === null) return null;
  ctx.evidence.prices.add(moneyKey(ctx.workspace.currency, amountMinor));
  // Price labels follow the currency's home format so the guard parses them unambiguously.
  return formatMoney(
    { amountMinor, currency: ctx.workspace.currency },
    ctx.workspace.currency === "JPY" ? "ja-JP" : "pt-BR",
  );
}

async function loadServices(ctx: RunContext, ids?: string[]) {
  let q = ctx.db
    .from("services")
    .select("id, name, duration_minutes, buffer_minutes, price_minor, requires_manual_quote, position")
    .eq("workspace_id", ctx.workspace.id)
    .eq("is_active", true)
    .is("archived_at", null)
    .order("position")
    .limit(50);
  if (ids) q = q.in("id", ids);
  const { data, error } = await q;
  if (error) throw new Error(`ai.services ${error.code}`);
  return data;
}

function permission(ctx: RunContext, tool: ToolName, extraGate: BusinessGate = {}): Permission {
  const action = TOOL_ACTION[tool];
  if (!action) return "allowed";
  return resolveAiPermission({
    mode: ctx.mode,
    action,
    settings: ctx.permissions,
    gate: { ...ctx.gate, ...extraGate },
  });
}

async function run(ctx: RunContext, tool: ToolName, args: Record<string, unknown>): Promise<ToolOutcome> {
  const perm = permission(ctx, tool);
  if (perm === "denied") return err("PERMISSION_DENIED", "denied");

  switch (tool) {
    case "get_business_information": {
      const [settings, rules] = await Promise.all([
        getBusinessSettings(wsRef(ctx), ctx.db),
        getAvailabilityRules(wsRef(ctx), ctx.db),
      ]);
      const hours = rules.map((r) => {
        const start = r.start_time.slice(0, 5);
        const end = r.end_time.slice(0, 5);
        ctx.evidence.times.add(start).add(end);
        return `${WEEKDAYS[ctx.locale][r.weekday]} ${start}-${end}`;
      });
      const a = settings.address;
      return ok({
        kind: "business",
        name: ctx.workspace.name,
        address: [a.line1, a.line2, a.city, a.region, a.postalCode].filter(Boolean).join(", "),
        hours,
        cancellationNoticeHours: settings.cancellationNoticeHours,
        rescheduleNoticeHours: settings.rescheduleNoticeHours,
      });
    }
    case "search_knowledge": {
      const { data, error } = await ctx.db
        .from("knowledge_entries")
        .select("question, answer, locale, tags")
        .eq("workspace_id", ctx.workspace.id)
        .eq("is_active", true)
        .limit(200);
      if (error) throw new Error(`ai.knowledge ${error.code}`);
      const words = String(args.query)
        .toLowerCase()
        .split(/[\s,.!?、。？！]+/)
        .filter((w) => w.length >= 2);
      const score = (e: { question: string; answer: string; tags: string[]; locale: string }) => {
        const hay = `${e.question} ${e.tags.join(" ")}`.toLowerCase();
        const cjk = /[\u3040-\u30ff\u4e00-\u9faf]/.test(String(args.query));
        const hits = cjk
          ? [...String(args.query)].filter((ch) => /[\u3040-\u30ff\u4e00-\u9faf]/.test(ch) && hay.includes(ch)).length /
            2
          : words.filter((w) => hay.includes(w)).length;
        return hits + (e.locale === ctx.locale ? 0.5 : 0);
      };
      const entries = data
        .map((e) => ({ e, s: score(e) }))
        .filter((x) => x.s >= 1)
        .sort((a, b) => b.s - a.s)
        .slice(0, 3)
        .map(({ e }) => {
          for (const p of extractPrices(e.answer)) ctx.evidence.prices.add(p);
          for (const t of extractTimes(e.answer)) ctx.evidence.times.add(t);
          return { question: e.question, answer: e.answer };
        });
      return ok({ kind: "knowledge", entries });
    }
    case "get_available_services": {
      const services = await loadServices(ctx);
      return ok({
        kind: "services",
        services: services.map((s) => ({
          id: s.id,
          name: pickLocalized(s.name, ctx.locale),
          durationMinutes: s.duration_minutes,
          manualQuote: s.requires_manual_quote,
          priceLabel: s.requires_manual_quote ? null : price(ctx, s.price_minor),
        })),
      });
    }
    case "check_availability": {
      const ids = args.serviceIds as string[];
      const services = await loadServices(ctx, ids);
      if (services.length !== new Set(ids).size) return err("INVALID_ITEMS");
      if (services.some((s) => s.requires_manual_quote)) return err("MANUAL_QUOTE_REQUIRED");
      const date = String(args.date);
      const res = await getAvailableSlots(
        wsRef(ctx),
        { date, serviceIds: ids, addonIds: [], clientId: ctx.clientId, excludeAppointmentId: null },
        ctx.now,
        { db: ctx.db, applyMinLead: true },
      );
      const around = typeof args.around === "string" ? args.around : null;
      const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
      const picked = around
        ? [...res.slots]
            .sort(
              (x, y) =>
                Math.abs(minutes(slotLabel(ctx, x).time) - minutes(around)) -
                Math.abs(minutes(slotLabel(ctx, y).time) - minutes(around)),
            )
            .slice(0, 5)
            .sort()
        : res.slots.slice(0, 5);
      const slots = picked.map((startAt) => {
        const l = slotLabel(ctx, startAt);
        ctx.evidence.times.add(l.time);
        return { startAt, ...l };
      });
      return ok({ kind: "availability", date, dateLabel: formatDateKey(date, ctx.locale, "long"), slots });
    }
    case "calculate_appointment_quote": {
      const ids = args.serviceIds as string[];
      const services = await loadServices(ctx, ids);
      if (services.length !== new Set(ids).size) return err("INVALID_ITEMS");
      const manual = services.some((s) => s.requires_manual_quote);
      const total = services.reduce((n, s) => n + (s.price_minor ?? 0), 0);
      const duration = services.reduce((n, s) => n + s.duration_minutes, 0);
      return ok({
        kind: "quote",
        manualQuote: manual,
        totalLabel: manual ? null : price(ctx, total),
        durationMinutes: duration,
      });
    }
    case "create_appointment": {
      const ids = args.serviceIds as string[];
      const startAt = new Date(String(args.startAt)).toISOString();
      const services = await loadServices(ctx, ids);
      if (services.length !== new Set(ids).size) return err("INVALID_ITEMS");
      if (services.some((s) => s.requires_manual_quote)) return err("MANUAL_QUOTE_REQUIRED");
      const label = slotLabel(ctx, startAt);
      if (ctx.playground) {
        const res = await getAvailableSlots(
          wsRef(ctx),
          {
            date: zonedDateKey(new Date(startAt), ctx.workspace.timezone),
            serviceIds: ids,
            addonIds: [],
            clientId: null,
            excludeAppointmentId: null,
          },
          ctx.now,
          { db: ctx.db, applyMinLead: true },
        );
        if (!res.slots.includes(startAt)) return err("SLOT_UNAVAILABLE");
        const status = perm === "allowed" ? "confirmed" : "pending_approval";
        if (status === "confirmed") ctx.evidence.bookingConfirmed = true;
        ctx.evidence.times.add(label.time);
        return ok(
          { kind: "booking", status, simulated: true, ...label },
          status === "confirmed" ? "executed" : "needs_approval",
        );
      }
      const { data, error } = await ctx.db.rpc("ai_book_appointment", {
        p_run_id: ctx.runId,
        p_service_ids: ids,
        p_addon_ids: [],
        p_start_at: startAt,
        p_requires_approval: perm === "requires_approval",
        // Same run + same request = same booking (retries); ≤ 100 chars for appointments.idempotency_key.
        p_idempotency_key: `ai:${ctx.runId}:${createHash("sha256")
          .update(`${ids.join(",")}|${startAt}`)
          .digest("hex")
          .slice(0, 16)}`,
      });
      if (error || !data) {
        log.warn({ tool, code: error?.code, hint: error?.hint }, "ai booking refused");
        if (error?.code === "P0001" && error.hint === "RUN_NOT_ACTIVE") return err("RUN_NOT_ACTIVE");
        return err(error ? schedulingErrorCode(error) : "INTERNAL");
      }
      ctx.evidence.times.add(label.time);
      if (data.status === "confirmed") ctx.evidence.bookingConfirmed = true;
      return ok(
        { kind: "booking", status: data.status, appointmentId: data.id, ...label },
        data.status === "confirmed" ? "executed" : "needs_approval",
      );
    }
    case "list_my_appointments": {
      if (!ctx.clientId) return ok({ kind: "appointments", items: [] });
      const { data, error } = await ctx.db
        .from("appointments")
        .select("id, start_at, status")
        .eq("workspace_id", ctx.workspace.id)
        .eq("client_id", ctx.clientId)
        .in("status", ["requested", "pending_approval", "confirmed"])
        .gt("start_at", ctx.now.toISOString())
        .order("start_at")
        .limit(5);
      if (error) throw new Error(`ai.appointments ${error.code}`);
      return ok({
        kind: "appointments",
        items: data.map((a) => {
          const l = slotLabel(ctx, a.start_at);
          ctx.evidence.times.add(l.time);
          return { id: a.id, status: a.status, ...l };
        }),
      });
    }
    case "cancel_appointment": {
      if (ctx.playground || !ctx.clientId) return ok({ kind: "cancellation", status: "cancelled", simulated: true });
      const { data: appt } = await ctx.db
        .from("appointments")
        .select("start_at")
        .eq("workspace_id", ctx.workspace.id)
        .eq("client_id", ctx.clientId)
        .eq("id", String(args.appointmentId))
        .maybeSingle();
      if (!appt) return err("APPOINTMENT_NOT_FOUND");
      const settings = await getBusinessSettings(wsRef(ctx), ctx.db);
      const late = new Date(appt.start_at).getTime() - ctx.now.getTime() < settings.cancellationNoticeHours * 3_600_000;
      const p = permission(ctx, tool, { insideCancellationWindow: late });
      if (p === "denied") return err("PERMISSION_DENIED", "denied");
      const { data, error } = await ctx.db.rpc("ai_cancel_appointment", {
        p_run_id: ctx.runId,
        p_appointment_id: String(args.appointmentId),
        p_requires_approval: p === "requires_approval",
      });
      if (error) return err(error.hint ?? "INTERNAL");
      return ok({ kind: "cancellation", status: data }, data === "cancelled" ? "executed" : "needs_approval");
    }
    case "suggest_client_memory": {
      const title = String(args.title);
      const content = String(args.content ?? "");
      if (mentionsHealth(`${title} ${content}`)) return err("HEALTH_DATA_NOT_ALLOWED", "denied");
      if (ctx.playground || !ctx.clientId) return ok({ kind: "memory", status: "pending", simulated: true });
      const { error } = await ctx.db.rpc("ai_suggest_memory", {
        p_run_id: ctx.runId,
        p_category: args.category as Database["public"]["Enums"]["memory_category"],
        p_title: title,
        p_content: content,
        p_evidence_message_id: null as unknown as string,
      });
      if (error) return err(error.hint ?? "INTERNAL");
      return ok({ kind: "memory", status: "pending" });
    }
    case "request_manual_quote": {
      if (!ctx.playground) {
        const { error } = await ctx.db.rpc("ai_request_manual_quote", {
          p_run_id: ctx.runId,
          p_service_ids: args.serviceIds as string[],
        });
        if (error) return err(error.hint ?? "INTERNAL");
      }
      return { ...ok({ kind: "manual_quote", status: "requested" }), handoff: "manual_quote" };
    }
    case "handoff_to_human":
      return { ...ok({ kind: "handoff", status: "requested" }), handoff: String(args.reason) };
  }
}

export async function executeTool(ctx: RunContext, call: AiToolCall, index: number): Promise<ToolOutcome> {
  const name = call.name as ToolName;
  let outcome: ToolOutcome;
  let stored: Record<string, unknown> = {};
  if (!(name in TOOL_ARGS)) {
    outcome = err("UNKNOWN_TOOL", "denied");
  } else {
    let raw: unknown;
    try {
      raw = JSON.parse(call.arguments || "{}");
    } catch {
      raw = null;
    }
    const parsed = TOOL_ARGS[name].safeParse(raw);
    if (!parsed.success) {
      outcome = err("INVALID_ARGUMENTS", "denied");
    } else {
      stored = redactArguments(name, parsed.data as Record<string, unknown>);
      try {
        outcome = await run(ctx, name, parsed.data as Record<string, unknown>);
      } catch {
        outcome = err("INTERNAL");
      }
    }
  }
  await ctx.db.from("ai_actions").insert({
    workspace_id: ctx.workspace.id,
    ai_run_id: ctx.runId,
    tool_name: name.slice(0, 60),
    arguments: stored as NonNullable<Json>,
    decision: outcome.decision,
    result_code: outcome.resultCode,
    idempotency_key: `${ctx.runId}:${index}`,
  });
  return outcome;
}
