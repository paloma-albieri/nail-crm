"use server";

import { redirect } from "next/navigation";
import { getPublicEnv } from "@/config/env";
import { logger } from "@/lib/logger";
import { fail, ok, type ActionResult } from "@/lib/result";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  forgotPasswordSchema,
  resetPasswordSchema,
  safeNextPath,
  signInSchema,
  signUpSchema,
  toFieldErrors,
} from "../schemas";
import { mapAuthError } from "./auth-errors";

const log = logger.child({ module: "auth" });

export async function signUpAction(input: unknown): Promise<ActionResult<{ redirectTo: string }>> {
  const parsed = signUpSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_FAILED", { fieldErrors: toFieldErrors(parsed.error) });
  const { locale, displayName, email, password } = parsed.data;

  const supabase = await createSupabaseServerClient();
  // Latest published terms + privacy for the chosen locale; ids are resolved server-side, never trusted from the client.
  const { data: docs, error: docsError } = await supabase
    .from("legal_documents")
    .select("id, kind, version")
    .eq("locale", locale)
    .order("version", { ascending: false });
  if (docsError) {
    log.error({ err: docsError.message }, "failed to load legal documents");
    return fail("INTERNAL", { retryable: true });
  }
  const latest = ["terms", "privacy"].map((kind) => docs.find((d) => d.kind === kind)?.id).filter(Boolean);
  if (latest.length !== 2) {
    log.error("legal documents missing for locale");
    return fail("INTERNAL");
  }

  const { error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: `${getPublicEnv().NEXT_PUBLIC_APP_URL}/${locale}/app/dashboard`,
      data: { display_name: displayName, ui_locale: locale, accepted_legal_document_ids: latest },
    },
  });
  if (error) {
    const code = mapAuthError(error);
    if (code === "INTERNAL") log.error({ code: error.code }, "sign-up failed");
    return fail(code, { retryable: code === "RATE_LIMITED" });
  }
  // Same response whether or not the e-mail already exists (no account enumeration).
  return ok({ redirectTo: `/${locale}/check-email` });
}

export async function signInAction(input: unknown): Promise<ActionResult<{ redirectTo: string }>> {
  const parsed = signInSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_FAILED", { fieldErrors: toFieldErrors(parsed.error) });
  const { locale, email, password, next } = parsed.data;

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    const code = mapAuthError(error);
    if (code === "INTERNAL") log.error({ code: error.code }, "sign-in failed");
    return fail(code, { retryable: code === "RATE_LIMITED" });
  }
  return ok({ redirectTo: safeNextPath(next, `/${locale}/app/dashboard`) });
}

export async function signOutAction(formData: FormData): Promise<void> {
  const localeValue = formData.get("locale");
  const locale = localeValue === "ja-JP" ? "ja-JP" : "pt-BR";
  const supabase = await createSupabaseServerClient();
  await supabase.auth.signOut({ scope: "local" });
  redirect(`/${locale}/login?signedOut=1`);
}

export async function requestPasswordResetAction(input: unknown): Promise<ActionResult<{ redirectTo: string }>> {
  const parsed = forgotPasswordSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_FAILED", { fieldErrors: toFieldErrors(parsed.error) });
  const { locale, email } = parsed.data;

  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${getPublicEnv().NEXT_PUBLIC_APP_URL}/${locale}/reset-password`,
  });
  if (error && mapAuthError(error) === "RATE_LIMITED") return fail("RATE_LIMITED", { retryable: true });
  if (error) log.warn({ code: error.code }, "password reset request failed");
  // Always the same answer (no account enumeration).
  return ok({ redirectTo: `/${locale}/check-email` });
}

export async function updatePasswordAction(input: unknown): Promise<ActionResult<{ redirectTo: string }>> {
  const parsed = resetPasswordSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_FAILED", { fieldErrors: toFieldErrors(parsed.error) });
  const { locale, password } = parsed.data;

  const supabase = await createSupabaseServerClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) return fail("SESSION_REQUIRED");

  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    const code = mapAuthError(error);
    if (code === "INTERNAL") log.error({ code: error.code }, "password update failed");
    return fail(code);
  }
  return ok({ redirectTo: `/${locale}/app/dashboard?passwordUpdated=1` });
}
