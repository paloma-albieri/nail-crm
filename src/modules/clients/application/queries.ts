import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { WorkspaceContext } from "@/modules/workspaces";

export type ClientSummary = {
  id: string;
  fullName: string;
  preferredName: string | null;
  phoneE164: string | null;
  email: string | null;
  preferredLocale: "pt-BR" | "ja-JP" | null;
  birthDate: string | null;
  extraMinutesDefault: number;
  version: number;
};

const COLUMNS =
  "id, full_name, preferred_name, phone_e164, email, preferred_locale, birth_date, extra_minutes_default, version";

type Row = {
  id: string;
  full_name: string;
  preferred_name: string | null;
  phone_e164: string | null;
  email: string | null;
  preferred_locale: string | null;
  birth_date: string | null;
  extra_minutes_default: number;
  version: number;
};

const toSummary = (r: Row): ClientSummary => ({
  id: r.id,
  fullName: r.full_name,
  preferredName: r.preferred_name,
  phoneE164: r.phone_e164,
  email: r.email,
  preferredLocale: r.preferred_locale === "pt-BR" || r.preferred_locale === "ja-JP" ? r.preferred_locale : null,
  birthDate: r.birth_date,
  extraMinutesDefault: r.extra_minutes_default,
  version: r.version,
});

/** Escapes PostgREST `ilike` wildcards and filter separators in user input. */
function likePattern(term: string): string {
  return `%${term.replace(/[\\%_]/g, (c) => `\\${c}`).replace(/[,()]/g, " ")}%`;
}

export async function searchClients(ctx: WorkspaceContext, term = "", limit = 50): Promise<ClientSummary[]> {
  const supabase = await createSupabaseServerClient();
  let query = supabase
    .from("clients")
    .select(COLUMNS)
    .eq("workspace_id", ctx.workspace.id)
    .is("deleted_at", null)
    .order("full_name")
    .limit(limit);
  const t = term.trim().slice(0, 60);
  if (t !== "") {
    const p = likePattern(t);
    const digits = t.replace(/\D/g, "");
    query = query.or(
      [
        `full_name.ilike.${p}`,
        `preferred_name.ilike.${p}`,
        ...(digits.length >= 3 ? [`phone_e164.ilike.%${digits}%`] : []),
      ].join(","),
    );
  }
  const { data, error } = await query;
  if (error) throw new Error(`failed to load clients: ${error.code}`);
  return (data as Row[]).map(toSummary);
}

export async function getClient(ctx: WorkspaceContext, id: string): Promise<ClientSummary | null> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("clients")
    .select(COLUMNS)
    .eq("workspace_id", ctx.workspace.id)
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) {
    if (error.code === "22P02") return null;
    throw new Error(`failed to load client: ${error.code}`);
  }
  return data ? toSummary(data as Row) : null;
}
