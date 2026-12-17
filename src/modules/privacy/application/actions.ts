"use server";

import { logger } from "@/lib/logger";
import { fail, ok, type ActionResult } from "@/lib/result";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { toFieldErrors } from "@/lib/validation";
import { getCurrentUser } from "@/modules/auth";
import { mapDbError } from "@/modules/workspaces";
import { accountDeletionSchema } from "../schemas";

const log = logger.child({ module: "privacy" });

/**
 * Starts account deletion (BR-111): 30-day grace period, workspaces become read-only, then hard delete by the
 * maintenance worker. The user confirms by typing their own e-mail address.
 */
export async function requestAccountDeletionAction(input: unknown): Promise<ActionResult<{ dueAt: string }>> {
  const parsed = accountDeletionSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_FAILED", { fieldErrors: toFieldErrors(parsed.error) });
  const user = await getCurrentUser();
  if (!user) return fail("SESSION_REQUIRED");
  if (!user.email || parsed.data.confirmEmail !== user.email.toLowerCase()) {
    return fail("VALIDATION_FAILED", { fieldErrors: { confirmEmail: ["confirmEmailMismatch"] } });
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("request_account_deletion");
  if (error || !data?.due_at) {
    const code = error ? mapDbError(error) : "INTERNAL";
    if (code === "INTERNAL") log.error({ code: error?.code }, "request_account_deletion failed");
    return fail(code);
  }
  return ok({ dueAt: data.due_at });
}

export async function cancelAccountDeletionAction(): Promise<ActionResult<null>> {
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("cancel_account_deletion");
  if (error) {
    const code = mapDbError(error);
    if (code === "INTERNAL") log.error({ code: error.code }, "cancel_account_deletion failed");
    return fail(code);
  }
  return ok(null);
}
