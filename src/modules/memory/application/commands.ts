import "server-only";
import { logger } from "@/lib/logger";
import { fail, ok, type ActionResult, type ErrorCode } from "@/lib/result";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { toFieldErrors } from "@/lib/validation";
import type { WorkspaceContext } from "@/modules/workspaces";
import { memorySchema, toStructuredValue } from "../schemas";

const log = logger.child({ module: "memory" });

export function memoryErrorCode(error: { code: string; hint?: string | null }): ErrorCode {
  if (error.code === "P0001") {
    switch (error.hint) {
      case "CONSENT_REQUIRED":
        return "CONSENT_REQUIRED";
      case "VERSION_CONFLICT":
        return "VERSION_CONFLICT";
      case "INVALID_TRANSITION":
        return "INVALID_TRANSITION";
      default:
        return "VALIDATION_FAILED";
    }
  }
  if (error.code === "P0002") return "NOT_FOUND";
  if (error.code === "42501") return "FORBIDDEN";
  if (error.code === "23514" || error.code === "22P02" || error.code === "22023") return "VALIDATION_FAILED";
  return "INTERNAL";
}

function rpcFail(op: string, error: { code: string; hint?: string | null }): ActionResult<never> {
  const code = memoryErrorCode(error);
  // Never log memory text; ids and codes only.
  if (code === "INTERNAL") log.error({ op, code: error.code }, "memory rpc failed");
  return fail(code);
}

export async function saveMemory(
  ctx: WorkspaceContext,
  clientId: string,
  memoryId: string | null,
  input: unknown,
): Promise<ActionResult<{ id: string; version: number }>> {
  if (!ctx.canWrite) return fail("WORKSPACE_READ_ONLY");
  const parsed = memorySchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_FAILED", { fieldErrors: toFieldErrors(parsed.error) });
  const v = parsed.data;
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("save_client_memory", {
    p_client_id: clientId,
    p_memory_id: memoryId,
    p_category: v.category,
    p_visibility: v.visibility,
    p_title: v.title,
    p_content: v.content,
    ...(toStructuredValue(v) ? { p_structured_value: toStructuredValue(v) as never } : {}),
    ...(v.expectedVersion ? { p_expected_version: v.expectedVersion } : {}),
  } as never);
  if (error || !data) return error ? rpcFail("save", error) : fail("INTERNAL");
  const row = data as unknown as { id: string; version: number };
  return ok({ id: row.id, version: row.version });
}

export async function reviewMemory(
  ctx: WorkspaceContext,
  memoryId: string,
  approve: boolean,
): Promise<ActionResult<null>> {
  if (!ctx.canWrite) return fail("WORKSPACE_READ_ONLY");
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("review_client_memory", { p_memory_id: memoryId, p_approve: approve });
  return error ? rpcFail("review", error) : ok(null);
}

export async function archiveMemory(ctx: WorkspaceContext, memoryId: string): Promise<ActionResult<null>> {
  if (!ctx.canWrite) return fail("WORKSPACE_READ_ONLY");
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("archive_client_memory", { p_memory_id: memoryId });
  return error ? rpcFail("archive", error) : ok(null);
}

/** Returns restricted text to the owner; the database audits every call. */
export async function revealRestricted(
  ctx: WorkspaceContext,
  memoryId: string,
): Promise<ActionResult<{ text: string }>> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("reveal_restricted_memory", { p_memory_id: memoryId });
  if (error) return rpcFail("reveal", error);
  void ctx;
  return ok({ text: data ?? "" });
}
