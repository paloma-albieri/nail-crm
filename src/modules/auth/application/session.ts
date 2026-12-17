import "server-only";
import { redirect } from "next/navigation";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export type CurrentUser = {
  id: string;
  email: string | null;
  displayName: string | null;
  uiLocale: string;
  isPlatformAdmin: boolean;
};

/** Data Access Layer: returns the verified current user or null. Never trust proxy redirects alone. */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) return null;
  const userId = data.claims.sub;
  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name, ui_locale, platform_role")
    .eq("user_id", userId)
    .maybeSingle();
  return {
    id: userId,
    email: typeof data.claims.email === "string" ? data.claims.email : null,
    displayName: profile?.display_name ?? null,
    uiLocale: profile?.ui_locale ?? "pt-BR",
    isPlatformAdmin: profile?.platform_role === "platform_admin",
  };
}

export async function requireUser(locale: string): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect(`/${locale}/login`);
  return user;
}
