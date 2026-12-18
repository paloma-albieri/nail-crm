import "server-only";
import { logger } from "@/lib/logger";
import { fail, ok, type ActionResult } from "@/lib/result";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { parseDateKey, zonedWallTimeToUtc } from "@/lib/time";
import { toFieldErrors } from "@/lib/validation";
import { kickWorkers } from "@/modules/messaging";
import type { WorkspaceContext } from "@/modules/workspaces";
import { schedulingErrorCode } from "../domain/errors";
import { blockSchema, bookingSchema, rescheduleSchema, transitionSchema } from "../schemas";

const log = logger.child({ module: "scheduling" });

function rpcFail(op: string, error: { code: string; hint?: string | null }): ActionResult<never> {
  const code = schedulingErrorCode(error);
  if (code === "INTERNAL") log.error({ op, code: error.code }, "scheduling rpc failed");
  return fail(code, { retryable: code === "INTERNAL" });
}

/** Professional booking (source = professional). Price, duration and conflicts are decided by the database. */
export async function bookAppointment(ctx: WorkspaceContext, input: unknown): Promise<ActionResult<{ id: string }>> {
  if (!ctx.canWrite) return fail("WORKSPACE_READ_ONLY");
  const parsed = bookingSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_FAILED", { fieldErrors: toFieldErrors(parsed.error) });
  const v = parsed.data;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("book_appointment", {
    p_workspace_id: ctx.workspace.id,
    p_client_id: v.clientId,
    p_service_ids: v.serviceIds,
    p_addon_ids: v.addonIds,
    p_start_at: v.startAt,
    p_idempotency_key: v.idempotencyKey,
    p_status: "confirmed",
    p_notes: v.notes,
    p_override: v.override,
  });
  if (error || !data) return error ? rpcFail("book", error) : fail("INTERNAL");
  kickWorkers(); // automation messages (confirmation, cancellation, …) go out now, not at the next cron tick
  return ok({ id: data.id });
}

export async function transitionAppointment(
  ctx: WorkspaceContext,
  input: unknown,
): Promise<ActionResult<{ version: number }>> {
  if (!ctx.canWrite) return fail("WORKSPACE_READ_ONLY");
  const parsed = transitionSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_FAILED", { fieldErrors: toFieldErrors(parsed.error) });
  const v = parsed.data;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("transition_appointment", {
    p_appointment_id: v.appointmentId,
    p_to: v.to,
    p_expected_version: v.expectedVersion,
    ...(v.reason ? { p_reason: v.reason } : {}),
  });
  if (error || !data) return error ? rpcFail("transition", error) : fail("INTERNAL");
  kickWorkers(); // automation messages (confirmation, cancellation, …) go out now, not at the next cron tick
  return ok({ version: data.version });
}

/** Creates the new appointment and cancels the old one atomically (T-SCH-03); returns the new id. */
export async function rescheduleAppointment(
  ctx: WorkspaceContext,
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  if (!ctx.canWrite) return fail("WORKSPACE_READ_ONLY");
  const parsed = rescheduleSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_FAILED", { fieldErrors: toFieldErrors(parsed.error) });
  const v = parsed.data;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("reschedule_appointment", {
    p_appointment_id: v.appointmentId,
    p_new_start_at: v.startAt,
    p_expected_version: v.expectedVersion,
    p_idempotency_key: v.idempotencyKey,
    p_override: v.override,
  });
  if (error || !data) return error ? rpcFail("reschedule", error) : fail("INTERNAL");
  kickWorkers(); // automation messages (confirmation, cancellation, …) go out now, not at the next cron tick
  return ok({ id: data.id });
}

/** Wall-clock inputs are interpreted in the workspace timezone (BR-032). */
export async function createCalendarBlock(
  ctx: WorkspaceContext,
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  if (!ctx.canWrite) return fail("WORKSPACE_READ_ONLY");
  const parsed = blockSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_FAILED", { fieldErrors: toFieldErrors(parsed.error) });
  const v = parsed.data;
  const sd = parseDateKey(v.startDate);
  const ed = parseDateKey(v.endDate);
  if (!sd) return fail("VALIDATION_FAILED", { fieldErrors: { startDate: ["date"] } });
  if (!ed) return fail("VALIDATION_FAILED", { fieldErrors: { endDate: ["date"] } });
  const [sh = 0, sm = 0] = v.startTime.split(":").map(Number);
  const [eh = 0, em = 0] = v.endTime.split(":").map(Number);
  const tz = ctx.workspace.timezone;
  const start = zonedWallTimeToUtc({ ...sd, hour: sh, minute: sm }, tz);
  const end = zonedWallTimeToUtc({ ...ed, hour: eh, minute: em }, tz);
  if (end <= start) return fail("VALIDATION_FAILED", { fieldErrors: { endTime: ["endAfterStart"] } });
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("create_calendar_block", {
    p_workspace_id: ctx.workspace.id,
    p_kind: v.kind,
    p_start_at: start.toISOString(),
    p_end_at: end.toISOString(),
    ...(v.reason ? { p_reason: v.reason } : {}),
  });
  if (error || !data) return error ? rpcFail("create_block", error) : fail("INTERNAL");
  return ok({ id: data.id });
}

export async function deleteCalendarBlock(ctx: WorkspaceContext, blockId: string): Promise<ActionResult<null>> {
  if (!ctx.canWrite) return fail("WORKSPACE_READ_ONLY");
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.from("calendar_blocks").delete().eq("id", blockId).select("id");
  if (error) return rpcFail("delete_block", error);
  return data && data.length > 0 ? ok(null) : fail("NOT_FOUND");
}
