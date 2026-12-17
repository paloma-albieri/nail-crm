import "server-only";
import { cookies } from "next/headers";
import { logger } from "@/lib/logger";
import { fail, ok, type ActionResult } from "@/lib/result";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { toFieldErrors } from "@/lib/validation";
import { defaultRegionalSettings } from "../domain/regional";
import { toAvailabilityRules } from "../domain/working-hours";
import {
  appointmentRulesSchema,
  businessInfoSchema,
  businessProfileSchema,
  regionalSettingsSchema,
  workingHoursSubmitSchema,
} from "../schemas";
import { ACTIVE_WORKSPACE_COOKIE, activeWorkspaceCookieOptions, type WorkspaceContext } from "./context";
import { mapDbError } from "./db-errors";

const log = logger.child({ module: "workspaces" });

function writable(ctx: WorkspaceContext): ActionResult<never> | null {
  return ctx.canWrite ? null : fail("WORKSPACE_READ_ONLY");
}

/** Onboarding step 2 for a user without a workspace: creates it with regional defaults from the UI language. */
export async function createWorkspace(
  userUiLocale: string,
  input: unknown,
): Promise<ActionResult<{ workspaceId: string }>> {
  const parsed = businessInfoSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_FAILED", { fieldErrors: toFieldErrors(parsed.error) });
  const regional = defaultRegionalSettings(userUiLocale);

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("create_workspace", {
    p_name: parsed.data.name,
    p_description: parsed.data.description ?? "",
    p_country_code: regional.countryCode,
    p_locale: regional.locale,
    p_currency: regional.currency,
    p_timezone: regional.timezone,
  });
  if (error || !data) {
    const code = error ? mapDbError(error) : "INTERNAL";
    if (code === "INTERNAL") log.error({ code: error?.code }, "create_workspace failed");
    return fail(code);
  }
  (await cookies()).set(ACTIVE_WORKSPACE_COOKIE, data, activeWorkspaceCookieOptions());
  return ok({ workspaceId: data });
}

/** Name + description (onboarding step 2 when the workspace already exists). */
export async function updateBusinessInfo(ctx: WorkspaceContext, input: unknown): Promise<ActionResult<null>> {
  const denied = writable(ctx);
  if (denied) return denied;
  const parsed = businessInfoSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_FAILED", { fieldErrors: toFieldErrors(parsed.error) });

  const supabase = await createSupabaseServerClient();
  const ws = await supabase.from("workspaces").update({ name: parsed.data.name }).eq("id", ctx.workspace.id);
  if (ws.error) return fail(mapDbError(ws.error));
  const bs = await supabase
    .from("business_settings")
    .update({ description: parsed.data.description })
    .eq("workspace_id", ctx.workspace.id);
  if (bs.error) return fail(mapDbError(bs.error));
  return ok(null);
}

/** Settings → Business: name, description and address, with optimistic concurrency. */
export async function updateBusinessProfile(
  ctx: WorkspaceContext,
  input: unknown,
): Promise<ActionResult<{ version: number }>> {
  const denied = writable(ctx);
  if (denied) return denied;
  const parsed = businessProfileSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_FAILED", { fieldErrors: toFieldErrors(parsed.error) });
  const { name, description, address, expectedVersion } = parsed.data;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("business_settings")
    .update({ description, address })
    .eq("workspace_id", ctx.workspace.id)
    .eq("version", expectedVersion)
    .select("version");
  if (error) return fail(mapDbError(error));
  if (!data.length) return fail("VERSION_CONFLICT");

  if (name !== ctx.workspace.name) {
    const ws = await supabase.from("workspaces").update({ name }).eq("id", ctx.workspace.id);
    if (ws.error) return fail(mapDbError(ws.error));
  }
  return ok({ version: data[0]!.version });
}

/** Onboarding step 3 and Settings → Business: country, client-facing language, currency and timezone. */
export async function updateRegionalSettings(ctx: WorkspaceContext, input: unknown): Promise<ActionResult<null>> {
  const denied = writable(ctx);
  if (denied) return denied;
  const parsed = regionalSettingsSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_FAILED", { fieldErrors: toFieldErrors(parsed.error) });

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("workspaces")
    .update({
      country_code: parsed.data.countryCode,
      locale: parsed.data.locale,
      currency: parsed.data.currency,
      timezone: parsed.data.timezone,
    })
    .eq("id", ctx.workspace.id);
  if (error) return fail(mapDbError(error));
  return ok(null);
}

/** Onboarding step 6 and Settings → Policies. */
export async function updateAppointmentRules(
  ctx: WorkspaceContext,
  input: unknown,
): Promise<ActionResult<{ version: number }>> {
  const denied = writable(ctx);
  if (denied) return denied;
  const parsed = appointmentRulesSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_FAILED", { fieldErrors: toFieldErrors(parsed.error) });
  const v = parsed.data;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("business_settings")
    .update({
      min_lead_minutes: v.minLeadMinutes,
      max_lead_days: v.maxLeadDays,
      slot_granularity_minutes: v.slotGranularityMinutes,
      pending_hold_minutes: v.pendingHoldMinutes,
      auto_confirm: v.autoConfirm,
      cancellation_policy: { min_notice_hours: v.cancellationNoticeHours },
      reschedule_policy: { min_notice_hours: v.rescheduleNoticeHours },
    })
    .eq("workspace_id", ctx.workspace.id)
    .eq("version", v.expectedVersion)
    .select("version");
  if (error) return fail(mapDbError(error));
  if (!data.length) return fail("VERSION_CONFLICT");
  return ok({ version: data[0]!.version });
}

/** Onboarding step 5 and Settings → Availability: atomic replace (DB rejects overlaps with 23P01). */
export async function saveWorkingHours(
  ctx: WorkspaceContext,
  input: unknown,
): Promise<ActionResult<{ rules: number }>> {
  const denied = writable(ctx);
  if (denied) return denied;
  const parsed = workingHoursSubmitSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_FAILED", { fieldErrors: toFieldErrors(parsed.error) });

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("set_availability_rules", {
    p_workspace_id: ctx.workspace.id,
    p_rules: toAvailabilityRules(parsed.data.days),
  });
  if (error) {
    if (error.code === "23P01") return fail("OVERLAPPING_HOURS");
    const code = mapDbError(error);
    if (code === "INTERNAL") log.error({ code: error.code }, "set_availability_rules failed");
    return fail(code);
  }
  return ok({ rules: data ?? 0 });
}

/** Switches the active workspace; only workspaces the user belongs to are accepted. */
export async function switchActiveWorkspace(ctx: WorkspaceContext, workspaceId: string): Promise<ActionResult<null>> {
  if (!ctx.memberships.some((m) => m.workspaceId === workspaceId)) return fail("FORBIDDEN");
  (await cookies()).set(ACTIVE_WORKSPACE_COOKIE, workspaceId, activeWorkspaceCookieOptions());
  return ok(null);
}
