import "server-only";
import { logger } from "@/lib/logger";
import { fail, ok, type ActionResult } from "@/lib/result";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { toFieldErrors } from "@/lib/validation";
import { mapDbError, type WorkspaceContext } from "@/modules/workspaces";
import { normalizePhone } from "../domain/phone";
import { clientSchema } from "../schemas";

const log = logger.child({ module: "clients" });

export async function saveClient(
  ctx: WorkspaceContext,
  clientId: string | null,
  input: unknown,
): Promise<ActionResult<{ id: string; version: number }>> {
  if (!ctx.canWrite) return fail("WORKSPACE_READ_ONLY");
  const parsed = clientSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_FAILED", { fieldErrors: toFieldErrors(parsed.error) });
  const v = parsed.data;
  const phone = v.phone === "" ? null : normalizePhone(v.phone, ctx.workspace.countryCode);
  if (v.phone !== "" && phone === null) return fail("VALIDATION_FAILED", { fieldErrors: { phone: ["phone"] } });
  const row = {
    full_name: v.fullName,
    preferred_name: v.preferredName || null,
    phone_e164: phone,
    email: v.email || null,
    preferred_locale: v.preferredLocale || null,
    birth_date: v.birthDate || null,
    extra_minutes_default: v.extraMinutesDefault,
  };
  const supabase = await createSupabaseServerClient();
  const result =
    clientId === null
      ? await supabase
          .from("clients")
          .insert({ ...row, workspace_id: ctx.workspace.id })
          .select("id, version")
      : await supabase
          .from("clients")
          .update(row)
          .eq("id", clientId)
          .eq("version", v.expectedVersion ?? -1)
          .is("deleted_at", null)
          .select("id, version");
  if (result.error) {
    // 23505 here = another client already has this phone number.
    if (result.error.code === "23505") return fail("VALIDATION_FAILED", { fieldErrors: { phone: ["phoneTaken"] } });
    const code = mapDbError(result.error);
    if (code === "INTERNAL") log.error({ code: result.error.code }, "client write failed");
    return fail(code);
  }
  const saved = result.data?.[0];
  return saved ? ok(saved) : fail("VERSION_CONFLICT");
}
