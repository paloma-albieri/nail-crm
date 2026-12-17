import "server-only";
import { logger } from "@/lib/logger";
import { fail, ok, type ActionResult, type ErrorCode } from "@/lib/result";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { toFieldErrors } from "@/lib/validation";
import type { WorkspaceContext } from "@/modules/workspaces";
import { consentSchema, identitySchema, type Channel, type ConsentPurpose } from "../schemas";

/**
 * CRM operations on a client (Phase 4): channel identities, consents, duplicates and merge, export and erasure.
 * The database enforces tenancy (RLS) and the rules (SECURITY DEFINER RPCs re-check write access and audit).
 * Logs carry ids and error codes only, never client data.
 */
const log = logger.child({ module: "clients.crm" });

type DbError = { code: string; hint?: string | null };

export function crmErrorCode(error: DbError): ErrorCode {
  if (error.code === "P0001") {
    switch (error.hint) {
      case "MERGE_NOT_REVERTIBLE":
        return "MERGE_NOT_REVERTIBLE";
      case "CLIENT_HAS_UPCOMING":
        return "CLIENT_HAS_UPCOMING";
      case "INVALID_MERGE":
        return "VALIDATION_FAILED";
      default:
        return "CONFLICT";
    }
  }
  if (error.code === "P0002") return "NOT_FOUND";
  if (error.code === "42501") return "FORBIDDEN";
  if (error.code === "23505") return "CONFLICT";
  if (error.code === "23514" || error.code === "22P02" || error.code === "22023") return "VALIDATION_FAILED";
  return "INTERNAL";
}

function dbFail(op: string, error: DbError): ActionResult<never> {
  const code = crmErrorCode(error);
  if (code === "INTERNAL") log.error({ op, code: error.code }, "crm operation failed");
  return fail(code);
}

// ---------------------------------------------------------------- identities

export type ClientIdentity = {
  id: string;
  channel: Channel | "sandbox";
  externalUserId: string;
  displayName: string | null;
  verification: "unverified" | "channel_verified" | "professional_verified";
  linkedAt: string;
};

export async function listIdentities(ctx: WorkspaceContext, clientId: string): Promise<ClientIdentity[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("client_identities")
    .select("id, channel, external_user_id, display_name, verification_status, linked_at")
    .eq("workspace_id", ctx.workspace.id)
    .eq("client_id", clientId)
    .order("linked_at");
  if (error) throw new Error(`failed to load identities: ${error.code}`);
  return data.map((r) => ({
    id: r.id,
    channel: r.channel,
    externalUserId: r.external_user_id,
    displayName: r.display_name,
    verification: r.verification_status,
    linkedAt: r.linked_at,
  }));
}

export async function addIdentity(
  ctx: WorkspaceContext,
  clientId: string,
  input: unknown,
): Promise<ActionResult<null>> {
  if (!ctx.canWrite) return fail("WORKSPACE_READ_ONLY");
  const parsed = identitySchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_FAILED", { fieldErrors: toFieldErrors(parsed.error) });
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("client_identities").insert({
    workspace_id: ctx.workspace.id,
    client_id: clientId,
    channel: parsed.data.channel,
    external_user_id: parsed.data.externalUserId,
    display_name: parsed.data.displayName || null,
    verification_status: "professional_verified",
  });
  if (error?.code === "23505") return fail("VALIDATION_FAILED", { fieldErrors: { externalUserId: ["identityTaken"] } });
  return error ? dbFail("identity.add", error) : ok(null);
}

export async function removeIdentity(ctx: WorkspaceContext, identityId: string): Promise<ActionResult<null>> {
  if (!ctx.canWrite) return fail("WORKSPACE_READ_ONLY");
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("client_identities")
    .delete()
    .eq("workspace_id", ctx.workspace.id)
    .eq("id", identityId)
    .select("id");
  if (error) return dbFail("identity.remove", error);
  return data.length ? ok(null) : fail("NOT_FOUND");
}

// ---------------------------------------------------------------- consents

export type CurrentConsent = { purpose: ConsentPurpose; granted: boolean; source: string; recordedAt: string };

export async function listCurrentConsents(ctx: WorkspaceContext, clientId: string): Promise<CurrentConsent[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("current_consents")
    .select("purpose, granted, source, recorded_at")
    .eq("workspace_id", ctx.workspace.id)
    .eq("client_id", clientId);
  if (error) throw new Error(`failed to load consents: ${error.code}`);
  return data.flatMap((r) =>
    r.purpose && r.granted !== null && r.source && r.recorded_at
      ? [{ purpose: r.purpose as ConsentPurpose, granted: r.granted, source: r.source, recordedAt: r.recorded_at }]
      : [],
  );
}

export async function recordConsent(
  ctx: WorkspaceContext,
  clientId: string,
  input: unknown,
): Promise<ActionResult<null>> {
  if (!ctx.canWrite) return fail("WORKSPACE_READ_ONLY");
  const parsed = consentSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_FAILED", { fieldErrors: toFieldErrors(parsed.error) });
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("record_consent", {
    p_client_id: clientId,
    p_purpose: parsed.data.purpose,
    p_granted: parsed.data.granted,
    ...(parsed.data.note ? { p_note: parsed.data.note } : {}),
  });
  return error ? dbFail("consent.record", error) : ok(null);
}

// ---------------------------------------------------------------- duplicates and merge

export type DuplicatePair = {
  reason: string;
  score: number;
  a: { id: string; name: string; phone: string | null; email: string | null };
  b: { id: string; name: string; phone: string | null; email: string | null };
};

export async function listDuplicates(ctx: WorkspaceContext): Promise<DuplicatePair[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("find_client_duplicates", { p_workspace_id: ctx.workspace.id });
  if (error) throw new Error(`failed to find duplicates: ${error.code}`);
  if (!data.length) return [];
  const ids = [...new Set(data.flatMap((d) => [d.client_a, d.client_b]))];
  const clients = await supabase
    .from("clients")
    .select("id, full_name, phone_e164, email")
    .eq("workspace_id", ctx.workspace.id)
    .in("id", ids);
  if (clients.error) throw new Error(`failed to load duplicate clients: ${clients.error.code}`);
  const byId = new Map(
    clients.data.map((c) => [c.id, { id: c.id, name: c.full_name, phone: c.phone_e164, email: c.email }]),
  );
  return data.flatMap((d) => {
    const a = byId.get(d.client_a);
    const b = byId.get(d.client_b);
    return a && b ? [{ reason: d.reason, score: d.score, a, b }] : [];
  });
}

export async function dismissDuplicate(ctx: WorkspaceContext, x: string, y: string): Promise<ActionResult<null>> {
  if (!ctx.canWrite) return fail("WORKSPACE_READ_ONLY");
  if (x === y) return fail("VALIDATION_FAILED");
  const [clientA, clientB] = x < y ? [x, y] : [y, x];
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("client_duplicate_dismissals")
    .insert({ workspace_id: ctx.workspace.id, client_a: clientA, client_b: clientB });
  // Already dismissed is fine (idempotent).
  if (error && error.code !== "23505") return dbFail("duplicate.dismiss", error);
  return ok(null);
}

export async function mergeClients(
  ctx: WorkspaceContext,
  sourceId: string,
  targetId: string,
): Promise<ActionResult<{ redirectTo: string }>> {
  if (!ctx.canWrite) return fail("WORKSPACE_READ_ONLY");
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("merge_clients", { p_source_client_id: sourceId, p_target_client_id: targetId });
  if (error) return dbFail("merge", error);
  log.info({ sourceId, targetId }, "clients merged");
  return ok({ redirectTo: `/app/clients/${targetId}` });
}

export type MergeEvent = {
  id: string;
  sourceClientId: string;
  sourceName: string;
  createdAt: string;
  revertedAt: string | null;
};

/** Merges into this client (most recent first), with the merged client's name for display. */
export async function listMergeEvents(ctx: WorkspaceContext, clientId: string): Promise<MergeEvent[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("client_merge_events")
    .select("id, source_client_id, created_at, reverted_at")
    .eq("workspace_id", ctx.workspace.id)
    .eq("target_client_id", clientId)
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) throw new Error(`failed to load merge events: ${error.code}`);
  if (!data.length) return [];
  const names = await supabase
    .from("clients")
    .select("id, full_name")
    .eq("workspace_id", ctx.workspace.id)
    .in(
      "id",
      data.map((d) => d.source_client_id),
    );
  if (names.error) throw new Error(`failed to load merged clients: ${names.error.code}`);
  const byId = new Map(names.data.map((n) => [n.id, n.full_name]));
  return data.map((d) => ({
    id: d.id,
    sourceClientId: d.source_client_id,
    sourceName: byId.get(d.source_client_id) ?? "—",
    createdAt: d.created_at,
    revertedAt: d.reverted_at,
  }));
}

export const MERGE_REVERT_DAYS = 30;

export function canRevertMerge(event: Pick<MergeEvent, "createdAt" | "revertedAt">, now: Date): boolean {
  return (
    event.revertedAt === null && now.getTime() - new Date(event.createdAt).getTime() < MERGE_REVERT_DAYS * 86_400_000
  );
}

export async function revertMerge(ctx: WorkspaceContext, eventId: string): Promise<ActionResult<null>> {
  if (!ctx.canWrite) return fail("WORKSPACE_READ_ONLY");
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("revert_client_merge", { p_event_id: eventId });
  if (error) return dbFail("merge.revert", error);
  log.info({ eventId }, "client merge reverted");
  return ok(null);
}

// ---------------------------------------------------------------- privacy

/** Full export of one client (data-subject request). The database audits the call. */
export async function exportClient(ctx: WorkspaceContext, clientId: string): Promise<ActionResult<{ json: string }>> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("export_client_data", { p_client_id: clientId });
  if (error) return dbFail("export", error);
  void ctx;
  return ok({ json: JSON.stringify(data, null, 2) });
}

export async function eraseClient(
  ctx: WorkspaceContext,
  clientId: string,
): Promise<ActionResult<{ redirectTo: string }>> {
  if (!ctx.canWrite) return fail("WORKSPACE_READ_ONLY");
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("erase_client", { p_client_id: clientId });
  if (error) return dbFail("erase", error);
  log.info({ clientId }, "client erased");
  return ok({ redirectTo: "/app/clients" });
}
