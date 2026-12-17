import "server-only";
import { fail, ok, type ActionResult } from "@/lib/result";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { toFieldErrors } from "@/lib/validation";
import { profileSchema } from "../schemas";

/** Updates the signed-in user's own profile (RLS + column grants allow only display_name and ui_locale). */
export async function updateProfile(input: unknown): Promise<ActionResult<{ uiLocale: string }>> {
  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_FAILED", { fieldErrors: toFieldErrors(parsed.error) });

  const supabase = await createSupabaseServerClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return fail("SESSION_REQUIRED");

  const { data, error } = await supabase
    .from("profiles")
    .update({ display_name: parsed.data.displayName, ui_locale: parsed.data.uiLocale })
    .eq("user_id", userId)
    .select("ui_locale");
  if (error || !data.length) return fail("INTERNAL", { retryable: true });
  return ok({ uiLocale: parsed.data.uiLocale });
}
