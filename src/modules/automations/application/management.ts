import "server-only";
import { fail, ok, type ActionResult, type ErrorCode } from "@/lib/result";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { toFieldErrors } from "@/lib/validation";
import { mapDbError, type WorkspaceContext } from "@/modules/workspaces";
import type { Tables } from "@/types/database";
import { AUTOMATION_KEYS, type AutomationKey, type Timing } from "../domain/rules";
import { defaultTemplate, type AppLocale } from "../domain/templates";
import { automationRuleSchema, messageTemplateSchema, toTiming } from "../schemas";

/**
 * Professional-facing automation settings, texts and activity. Runs with the user's session: RLS for reads and
 * SECURITY DEFINER RPCs (can_write_workspace + audit) for writes.
 */
export type AutomationRule = Omit<Tables<"automation_rules">, "timing"> & { key: AutomationKey; timing: Timing };
export type TemplateView = {
  locale: AppLocale;
  body: string;
  isDefault: boolean;
  defaultBody: string;
  whatsappTemplateName: string | null;
  providerStatus: Tables<"message_templates">["provider_status"];
};
export type UpcomingJob = {
  id: string;
  ruleKey: AutomationKey;
  runAt: string;
  appointmentStartAt: string;
  clientName: string;
};
export type ActivityEntry = {
  id: string;
  ruleKey: AutomationKey;
  outcome: "sent" | "skipped" | "cancelled" | "failed" | "dead_letter";
  reason: string | null;
  channel: string | null;
  createdAt: string;
  clientName: string;
};

function rpcError(error: { code: string; hint: string }): ErrorCode {
  if (error.code === "P0001" && error.hint === "VERSION_CONFLICT") return "VERSION_CONFLICT";
  return mapDbError(error);
}

const clientName = (c: { full_name: string; preferred_name: string | null } | null) =>
  c ? c.preferred_name || c.full_name : "";

export async function listAutomationRules(ctx: WorkspaceContext): Promise<AutomationRule[]> {
  const db = await createSupabaseServerClient();
  const { data, error } = await db.from("automation_rules").select("*").eq("workspace_id", ctx.workspace.id);
  if (error) throw new Error("failed to load automation rules");
  const order = new Map(AUTOMATION_KEYS.map((k, i) => [k, i]));
  return (data as AutomationRule[]).sort((a, b) => order.get(a.key)! - order.get(b.key)!);
}

export async function getTemplates(ctx: WorkspaceContext, key: AutomationKey): Promise<TemplateView[]> {
  const db = await createSupabaseServerClient();
  const { data, error } = await db
    .from("message_templates")
    .select("locale, body, whatsapp_template_name, provider_status")
    .eq("workspace_id", ctx.workspace.id)
    .eq("key", key);
  if (error) throw new Error("failed to load templates");
  return (["pt-BR", "ja-JP"] as const).map((locale) => {
    const row = data.find((r) => r.locale === locale);
    return {
      locale,
      body: row?.body ?? defaultTemplate(key, locale),
      isDefault: !row,
      defaultBody: defaultTemplate(key, locale),
      whatsappTemplateName: row?.whatsapp_template_name ?? null,
      providerStatus: row?.provider_status ?? "not_submitted",
    };
  });
}

export async function listUpcomingJobs(ctx: WorkspaceContext, limit = 20): Promise<UpcomingJob[]> {
  const db = await createSupabaseServerClient();
  const { data, error } = await db
    .from("notification_jobs")
    .select("id, rule_key, run_at, appointment_start_at, clients(full_name, preferred_name)")
    .eq("workspace_id", ctx.workspace.id)
    .in("status", ["scheduled", "failed"])
    .order("run_at")
    .limit(limit);
  if (error) throw new Error("failed to load upcoming automations");
  return data.map((j) => ({
    id: j.id,
    ruleKey: j.rule_key,
    runAt: j.run_at,
    appointmentStartAt: j.appointment_start_at,
    clientName: clientName(j.clients),
  }));
}

export async function listAutomationActivity(ctx: WorkspaceContext, limit = 30): Promise<ActivityEntry[]> {
  const db = await createSupabaseServerClient();
  const { data, error } = await db
    .from("automation_execution_logs")
    .select("id, rule_key, outcome, reason, channel, created_at, notification_jobs(clients(full_name, preferred_name))")
    .eq("workspace_id", ctx.workspace.id)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error("failed to load automation activity");
  return data.map((l) => ({
    id: l.id,
    ruleKey: l.rule_key,
    outcome: l.outcome as ActivityEntry["outcome"],
    reason: l.reason,
    channel: l.channel,
    createdAt: l.created_at,
    clientName: clientName(l.notification_jobs?.clients ?? null),
  }));
}

/** Count of jobs skipped for setup problems in the last `days` days (banner on the settings page). */
export async function countSetupWarnings(ctx: WorkspaceContext, days: number): Promise<number> {
  const since = new Date(Date.now() - days * 24 * 3600 * 1000);
  const db = await createSupabaseServerClient();
  const { count, error } = await db
    .from("automation_execution_logs")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", ctx.workspace.id)
    .eq("outcome", "skipped")
    .in("reason", ["template_not_approved", "no_proactive_on_channel", "no_channel", "channel_not_connected"])
    .gte("created_at", since.toISOString());
  if (error) throw new Error("failed to count automation warnings");
  return count ?? 0;
}

export async function updateAutomationRule(
  ctx: WorkspaceContext,
  input: unknown,
): Promise<ActionResult<{ version: number }>> {
  if (!ctx.canWrite) return fail("WORKSPACE_READ_ONLY");
  const parsed = automationRuleSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_FAILED", { fieldErrors: toFieldErrors(parsed.error) });
  const v = parsed.data;
  const db = await createSupabaseServerClient();
  const { data, error } = await db.rpc("update_automation_rule", {
    p_workspace_id: ctx.workspace.id,
    p_key: v.key,
    p_enabled: v.enabled,
    p_timing: toTiming(v.key, v.hours),
    p_expected_version: v.expectedVersion,
  });
  if (error) return fail(rpcError(error));
  return ok({ version: data.version });
}

export async function saveMessageTemplate(ctx: WorkspaceContext, input: unknown): Promise<ActionResult<null>> {
  if (!ctx.canWrite) return fail("WORKSPACE_READ_ONLY");
  const parsed = messageTemplateSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_FAILED", { fieldErrors: toFieldErrors(parsed.error) });
  const db = await createSupabaseServerClient();
  const { error } = await db.rpc("save_message_template", {
    p_workspace_id: ctx.workspace.id,
    p_key: parsed.data.key,
    p_locale: parsed.data.locale,
    p_body: parsed.data.body,
  });
  if (error) return fail(rpcError(error));
  return ok(null);
}

export async function resetMessageTemplate(
  ctx: WorkspaceContext,
  key: AutomationKey,
  locale: AppLocale,
): Promise<ActionResult<null>> {
  if (!ctx.canWrite) return fail("WORKSPACE_READ_ONLY");
  const db = await createSupabaseServerClient();
  const { error } = await db.rpc("reset_message_template", {
    p_workspace_id: ctx.workspace.id,
    p_key: key,
    p_locale: locale,
  });
  if (error) return fail(rpcError(error));
  return ok(null);
}
