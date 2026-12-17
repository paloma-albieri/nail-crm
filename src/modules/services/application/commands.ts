import "server-only";
import type { PostgrestError } from "@supabase/supabase-js";
import { logger } from "@/lib/logger";
import { parseMajorToMinor, type Currency } from "@/lib/money";
import { fail, ok, type ActionResult } from "@/lib/result";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { toFieldErrors } from "@/lib/validation";
import { mapDbError, type WorkspaceContext } from "@/modules/workspaces";
import { toLocalizedText } from "../domain/localized";
import { addonSchema, serviceSchema } from "../schemas";

const log = logger.child({ module: "services" });

function toMinor(value: string, currency: Currency): number | "invalid" {
  try {
    return parseMajorToMinor(value, currency);
  } catch {
    return "invalid";
  }
}

function dbFail(op: string, error: PostgrestError): ActionResult<never> {
  const code = mapDbError(error);
  if (code === "INTERNAL") log.error({ op, code: error.code }, "service catalog write failed");
  return fail(code);
}

/** Replaces the add-ons offered with a service. Add-on ids are checked by the composite FK (same workspace). */
async function replaceLinks(ctx: WorkspaceContext, serviceId: string, addonIds: string[]) {
  const supabase = await createSupabaseServerClient();
  const del = await supabase.from("service_addon_links").delete().eq("service_id", serviceId);
  if (del.error) return del.error;
  if (addonIds.length === 0) return null;
  const ins = await supabase
    .from("service_addon_links")
    .insert(
      [...new Set(addonIds)].map((addon_id) => ({ workspace_id: ctx.workspace.id, service_id: serviceId, addon_id })),
    );
  return ins.error;
}

export async function saveService(
  ctx: WorkspaceContext,
  serviceId: string | null,
  input: unknown,
): Promise<ActionResult<{ id: string; version: number }>> {
  if (!ctx.canWrite) return fail("WORKSPACE_READ_ONLY");
  const parsed = serviceSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_FAILED", { fieldErrors: toFieldErrors(parsed.error) });
  const v = parsed.data;
  let priceMinor: number | null = null;
  if (v.price !== "") {
    const minor = toMinor(v.price, ctx.workspace.currency);
    if (minor === "invalid") return fail("VALIDATION_FAILED", { fieldErrors: { price: ["priceFormat"] } });
    priceMinor = minor;
  }
  const row = {
    name: toLocalizedText(v.namePt, v.nameJa),
    description: v.descriptionPt || v.descriptionJa ? toLocalizedText(v.descriptionPt, v.descriptionJa) : null,
    price_minor: priceMinor,
    requires_manual_quote: v.requiresManualQuote,
    duration_minutes: v.durationMinutes,
    buffer_minutes: v.bufferMinutes,
    maintenance_interval_days: v.maintenanceIntervalDays,
    is_active: v.isActive,
  };

  const supabase = await createSupabaseServerClient();
  let saved: { id: string; version: number };
  if (serviceId === null) {
    const { data, error } = await supabase
      .from("services")
      .insert({ ...row, workspace_id: ctx.workspace.id, currency: ctx.workspace.currency })
      .select("id, version")
      .single();
    if (error) return dbFail("insert_service", error);
    saved = data;
  } else {
    if (!v.expectedVersion) return fail("VALIDATION_FAILED");
    const { data, error } = await supabase
      .from("services")
      .update(row)
      .eq("id", serviceId)
      .eq("version", v.expectedVersion)
      .select("id, version");
    if (error) return dbFail("update_service", error);
    if (!data || data.length === 0) return fail("VERSION_CONFLICT");
    saved = data[0]!;
  }
  const linkError = await replaceLinks(ctx, saved.id, v.addonIds);
  if (linkError) return dbFail("link_addons", linkError);
  return ok(saved);
}

/** Archive keeps the row for history (appointments keep their snapshots, BR-023). */
export async function archiveService(ctx: WorkspaceContext, serviceId: string): Promise<ActionResult<null>> {
  if (!ctx.canWrite) return fail("WORKSPACE_READ_ONLY");
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("services")
    .update({ archived_at: new Date().toISOString(), is_active: false })
    .eq("id", serviceId)
    .select("id");
  if (error) return dbFail("archive_service", error);
  return data && data.length > 0 ? ok(null) : fail("NOT_FOUND");
}

export async function saveAddon(
  ctx: WorkspaceContext,
  addonId: string | null,
  input: unknown,
): Promise<ActionResult<{ id: string; version: number }>> {
  if (!ctx.canWrite) return fail("WORKSPACE_READ_ONLY");
  const parsed = addonSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_FAILED", { fieldErrors: toFieldErrors(parsed.error) });
  const v = parsed.data;
  const minor = toMinor(v.price, ctx.workspace.currency);
  if (minor === "invalid") return fail("VALIDATION_FAILED", { fieldErrors: { price: ["priceFormat"] } });
  const row = {
    name: toLocalizedText(v.namePt, v.nameJa),
    price_minor: minor,
    duration_minutes: v.durationMinutes,
    is_active: v.isActive,
  };
  const supabase = await createSupabaseServerClient();
  if (addonId === null) {
    const { data, error } = await supabase
      .from("service_addons")
      .insert({ ...row, workspace_id: ctx.workspace.id, currency: ctx.workspace.currency })
      .select("id, version")
      .single();
    return error ? dbFail("insert_addon", error) : ok(data);
  }
  if (!v.expectedVersion) return fail("VALIDATION_FAILED");
  const { data, error } = await supabase
    .from("service_addons")
    .update(row)
    .eq("id", addonId)
    .eq("version", v.expectedVersion)
    .select("id, version");
  if (error) return dbFail("update_addon", error);
  return data && data.length > 0 ? ok(data[0]!) : fail("VERSION_CONFLICT");
}

export async function archiveAddon(ctx: WorkspaceContext, addonId: string): Promise<ActionResult<null>> {
  if (!ctx.canWrite) return fail("WORKSPACE_READ_ONLY");
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("service_addons")
    .update({ archived_at: new Date().toISOString(), is_active: false })
    .eq("id", addonId)
    .select("id");
  if (error) return dbFail("archive_addon", error);
  if (!data || data.length === 0) return fail("NOT_FOUND");
  await supabase.from("service_addon_links").delete().eq("addon_id", addonId);
  return ok(null);
}
