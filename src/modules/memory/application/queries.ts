import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";
import type { WorkspaceContext } from "@/modules/workspaces";
import { buildContextFromRows, type AuthorizedClientContext, type ContextPurpose } from "../domain/context";
import { AI_ALLOWED_VISIBILITIES, type MemoryRow } from "../domain/types";

const COLUMNS =
  "id, category, visibility, source, approval_status, title, content, structured_value, confidence, expires_at, updated_at, version";

type Row = {
  id: string;
  category: MemoryRow["category"];
  visibility: MemoryRow["visibility"];
  source: MemoryRow["source"];
  approval_status: MemoryRow["approvalStatus"];
  title: string;
  content: string | null;
  structured_value: unknown;
  confidence: number | null;
  expires_at: string | null;
  updated_at: string;
  version: number;
};

const toRow = (r: Row): MemoryRow => ({
  id: r.id,
  category: r.category,
  visibility: r.visibility,
  source: r.source,
  approvalStatus: r.approval_status,
  title: r.title,
  content: r.content,
  structuredValue: r.structured_value,
  confidence: r.confidence,
  expiresAt: r.expires_at,
  updatedAt: r.updated_at,
  version: r.version,
});

/** Everything for the professional UI (restricted rows carry no text; it is revealed on demand). */
export async function listClientMemory(ctx: WorkspaceContext, clientId: string): Promise<MemoryRow[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("client_memory")
    .select(COLUMNS)
    .eq("workspace_id", ctx.workspace.id)
    .eq("client_id", clientId)
    .in("approval_status", ["approved", "pending"])
    .order("updated_at", { ascending: false });
  if (error) throw new Error(`failed to load memory: ${error.code}`);
  return (data as Row[]).map(toRow);
}

/**
 * Server-side context builder (docs/CUSTOMER_MEMORY_ENGINE.md §6). The query itself is an allowlist: private and
 * restricted rows are never selected. When an identity is given it must belong to the client and be verified.
 * The Supabase client is injectable so the Phase 6 worker can call it with its own credentials.
 */
export async function buildAuthorizedClientContext(
  params: {
    workspaceId: string;
    clientId: string;
    purpose: ContextPurpose;
    identityId?: string;
    serviceIds?: string[];
    now?: Date;
  },
  supabase?: SupabaseClient<Database>,
): Promise<AuthorizedClientContext | null> {
  const db = supabase ?? (await createSupabaseServerClient());
  const { workspaceId, clientId } = params;
  const client = await db
    .from("clients")
    .select("full_name, preferred_name, preferred_locale")
    .eq("workspace_id", workspaceId)
    .eq("id", clientId)
    .is("deleted_at", null)
    .maybeSingle();
  if (client.error || !client.data) return null;

  if (params.identityId) {
    const identity = await db
      .from("client_identities")
      .select("client_id, verification_status")
      .eq("workspace_id", workspaceId)
      .eq("id", params.identityId)
      .maybeSingle();
    // Unverified links never unlock this client's history (cross-channel only via verified identity).
    if (identity.error || !identity.data || identity.data.client_id !== clientId) return null;
    if (identity.data.verification_status === "unverified") return null;
  }

  const [rows, restricted, consent, history] = await Promise.all([
    db
      .from("client_memory")
      .select(COLUMNS)
      .eq("workspace_id", workspaceId)
      .eq("client_id", clientId)
      .eq("approval_status", "approved")
      .in("visibility", [...AI_ALLOWED_VISIBILITIES]),
    db
      .from("client_memory")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .eq("client_id", clientId)
      .eq("approval_status", "approved")
      .eq("visibility", "restricted"),
    db.rpc("has_consent", { p_workspace_id: workspaceId, p_client_id: clientId, p_purpose: "ai_processing" }),
    db
      .from("appointments")
      .select("start_at, items:appointment_items(name_snapshot, item_type)")
      .eq("workspace_id", workspaceId)
      .eq("client_id", clientId)
      .eq("status", "completed")
      .order("start_at", { ascending: false })
      .limit(5),
  ]);
  if (rows.error || restricted.error || consent.error || history.error)
    throw new Error("failed to build client context");
  const locale =
    client.data.preferred_locale === "ja-JP" ? "ja-JP" : client.data.preferred_locale === "pt-BR" ? "pt-BR" : null;
  return buildContextFromRows({
    purpose: params.purpose,
    client: { fullName: client.data.full_name, preferredName: client.data.preferred_name, preferredLocale: locale },
    rows: (rows.data as Row[]).map(toRow),
    hasRestricted: (restricted.count ?? 0) > 0,
    aiProcessingConsent: consent.data === true,
    recentServices: history.data.map((a) => {
      const first = a.items.find((i) => i.item_type === "service")?.name_snapshot as Record<string, string> | undefined;
      const name = (locale && first?.[locale]) || first?.["pt-BR"] || first?.["ja-JP"] || "";
      return { service: name, on: a.start_at.slice(0, 10) };
    }),
    ...(params.serviceIds ? { serviceIds: params.serviceIds } : {}),
    now: params.now ?? new Date(),
  });
}

/** Approved operational rules (raw JSON; parse with `parseRules`). */
export async function getOperationalRules(
  workspaceId: string,
  clientId: string,
  db?: SupabaseClient<Database>,
): Promise<unknown[]> {
  const supabase = db ?? (await createSupabaseServerClient());
  const { data, error } = await supabase.rpc("client_operational_rules", {
    p_workspace_id: workspaceId,
    p_client_id: clientId,
  });
  if (error) throw new Error(`failed to load operational rules: ${error.code}`);
  return (data ?? []) as unknown[];
}
