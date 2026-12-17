import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getCurrentUser, type CurrentUser } from "@/modules/auth";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";
import { pickActiveWorkspace } from "../domain/active-workspace";

export const ACTIVE_WORKSPACE_COOKIE = "nc_active_workspace";

type WorkspaceStatus = Database["public"]["Enums"]["workspace_status"];

export type ActiveWorkspace = {
  id: string;
  name: string;
  slug: string;
  countryCode: "JP" | "BR";
  locale: "pt-BR" | "ja-JP";
  currency: "JPY" | "BRL";
  timezone: string;
  status: WorkspaceStatus;
};

export type WorkspaceContext = {
  user: CurrentUser;
  workspace: ActiveWorkspace;
  role: Database["public"]["Enums"]["member_role"];
  memberships: { workspaceId: string; name: string }[];
  /** Owner of a workspace that accepts writes (not pending deletion / suspended). Mirrors can_write_workspace(). */
  canWrite: boolean;
};

/**
 * Data Access Layer: resolves the verified user and their active workspace for this request.
 * The workspace id is never taken from the client: the cookie is only a preference validated against
 * the memberships that RLS lets this user read (BR-002, docs/API_CONTRACTS.md §1).
 */
export const getWorkspaceContext = cache(
  async (): Promise<{ user: CurrentUser; context: WorkspaceContext | null } | null> => {
    const user = await getCurrentUser();
    if (!user) return null;

    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase
      .from("workspace_members")
      .select(
        "role, created_at, workspace:workspaces(id, name, slug, country_code, locale, currency, timezone, status)",
      )
      .eq("user_id", user.id)
      .order("created_at", { ascending: true });
    if (error) throw new Error(`failed to load memberships: ${error.code}`);

    const memberships = (data ?? [])
      .filter((m) => m.workspace && m.workspace.status !== "deleted")
      .map((m) => ({ workspaceId: m.workspace!.id, role: m.role, workspace: m.workspace! }));

    const cookieStore = await cookies();
    const active = pickActiveWorkspace(memberships, cookieStore.get(ACTIVE_WORKSPACE_COOKIE)?.value);
    if (!active) return { user, context: null };

    const w = active.workspace;
    return {
      user,
      context: {
        user,
        role: active.role,
        memberships: memberships.map((m) => ({ workspaceId: m.workspaceId, name: m.workspace.name })),
        canWrite: active.role === "workspace_owner" && (w.status === "onboarding" || w.status === "active"),
        workspace: {
          id: w.id,
          name: w.name,
          slug: w.slug,
          countryCode: w.country_code as ActiveWorkspace["countryCode"],
          locale: w.locale as ActiveWorkspace["locale"],
          currency: w.currency as ActiveWorkspace["currency"],
          timezone: w.timezone,
          status: w.status,
        },
      },
    };
  },
);

/** For pages under /app: requires a session and a workspace; sends new users to onboarding. */
export async function requireWorkspace(locale: string): Promise<WorkspaceContext> {
  const result = await getWorkspaceContext();
  if (!result) redirect(`/${locale}/login`);
  if (!result.context) redirect(`/${locale}/app/onboarding`);
  return result.context;
}

export function activeWorkspaceCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  };
}
