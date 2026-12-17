import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { getPublicEnv } from "@/config/env";
import { routing } from "@/i18n/routing";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/modules/auth/schemas";

const ALLOWED_TYPES: EmailOtpType[] = ["email", "signup", "recovery", "email_change"];

/**
 * Target of the confirmation and recovery e-mails (supabase/templates/*.html).
 * Verifies the one-time token hash server-side and establishes the session cookie.
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const next = toRelativePath(searchParams.get("next"));
  const fallbackLocale = next?.split("/")[1] ?? routing.defaultLocale;
  const fallback = type === "recovery" ? `/${fallbackLocale}/reset-password` : `/${fallbackLocale}/app/dashboard`;
  const destination = safeNextPath(next, fallback);
  const safeLocale = destination.split("/")[1] ?? routing.defaultLocale;

  if (tokenHash && type && ALLOWED_TYPES.includes(type)) {
    const supabase = await createSupabaseServerClient();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) return NextResponse.redirect(new URL(destination, request.url));
  }
  return NextResponse.redirect(new URL(`/${safeLocale}/login?error=link`, request.url));
}

/** The e-mail template passes RedirectTo as an absolute URL; only our own origin is accepted. */
function toRelativePath(value: string | null): string | null {
  if (!value) return null;
  if (value.startsWith("/")) return value;
  try {
    const url = new URL(value);
    return url.origin === new URL(getPublicEnv().NEXT_PUBLIC_APP_URL).origin ? `${url.pathname}${url.search}` : null;
  } catch {
    return null;
  }
}
