import "server-only";
import { fail, ok, type ActionResult, type ErrorCode } from "@/lib/result";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { toFieldErrors } from "@/lib/validation";
import { kickWorkers } from "@/modules/messaging";
import { mapDbError, type WorkspaceContext } from "@/modules/workspaces";
import type { Json, Tables } from "@/types/database";
import { aiSettingsSchema, knowledgeSchema } from "../schemas";

/**
 * Professional-facing AI management: settings versions, knowledge base, approvals and conversation control.
 * Runs with the user's session (RLS + SECURITY DEFINER RPCs that check can_write_workspace).
 */
export type AiSettingsVersion = Tables<"ai_setting_versions">;

function rpcError(error: { code: string; hint: string }): ErrorCode {
  if (error.code === "P0001" && error.hint === "AI_DISABLED") return "AI_DISABLED";
  if (error.code === "P0001" && error.hint === "APPROVAL_EXPIRED") return "APPROVAL_EXPIRED";
  if (error.code === "P0001" && error.hint === "INVALID_TRANSITION") return "INVALID_TRANSITION";
  if (error.code === "P0001" && error.hint === "QUOTA_EXCEEDED") return "QUOTA_EXCEEDED";
  if (error.code === "P0001" && error.hint === "VERSION_CONFLICT") return "VERSION_CONFLICT";
  if (error.code === "23P01") return "SLOT_UNAVAILABLE";
  return mapDbError(error);
}

export async function getAiSettings(ctx: WorkspaceContext): Promise<{
  active: AiSettingsVersion | null;
  draft: AiSettingsVersion | null;
  versions: Pick<AiSettingsVersion, "id" | "version_number" | "published_at" | "autonomy_mode">[];
}> {
  const db = await createSupabaseServerClient();
  const [pointers, versions] = await Promise.all([
    db
      .from("ai_settings")
      .select("active_version_id, draft_version_id")
      .eq("workspace_id", ctx.workspace.id)
      .maybeSingle(),
    db
      .from("ai_setting_versions")
      .select("*")
      .eq("workspace_id", ctx.workspace.id)
      .order("version_number", { ascending: false })
      .limit(20),
  ]);
  if (pointers.error || versions.error) throw new Error("failed to load AI settings");
  const byId = new Map(versions.data.map((v) => [v.id, v]));
  return {
    active: pointers.data?.active_version_id ? (byId.get(pointers.data.active_version_id) ?? null) : null,
    draft: pointers.data?.draft_version_id ? (byId.get(pointers.data.draft_version_id) ?? null) : null,
    versions: versions.data
      .filter((v) => v.published_at)
      .map((v) => ({
        id: v.id,
        version_number: v.version_number,
        published_at: v.published_at,
        autonomy_mode: v.autonomy_mode,
      })),
  };
}

export async function saveAiSettingsDraft(
  ctx: WorkspaceContext,
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  if (!ctx.canWrite) return fail("WORKSPACE_READ_ONLY");
  const parsed = aiSettingsSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_FAILED", { fieldErrors: toFieldErrors(parsed.error) });
  const v = parsed.data;
  const localized = (pt: string | null, ja: string | null) => {
    const out: Record<string, string> = {};
    if (pt) out["pt-BR"] = pt;
    if (ja) out["ja-JP"] = ja;
    return Object.keys(out).length ? out : null;
  };
  const db = await createSupabaseServerClient();
  const { data, error } = await db.rpc("save_ai_settings_draft", {
    p_workspace_id: ctx.workspace.id,
    p_payload: {
      assistantName: v.assistantName,
      tonePreset: v.tonePreset,
      formalityLevel: v.formalityLevel,
      emojiFrequency: v.emojiFrequency,
      responseLength: v.responseLength,
      greetingMessage: localized(v.greetingPt, v.greetingJa),
      businessDescription: localized(v.descriptionPt, v.descriptionJa),
      autonomyMode: v.autonomyMode,
      permissions: v.permissions,
      // Health topics are always handed off; only the other two rules are configurable.
      handoffRules: { ...v.handoffRules, health_topic: true },
    } as Json,
  });
  if (error || !data) return fail(error ? rpcError(error) : "INTERNAL");
  return ok({ id: data.id });
}

export async function publishAiSettings(ctx: WorkspaceContext): Promise<ActionResult<{ versionNumber: number }>> {
  if (!ctx.canWrite) return fail("WORKSPACE_READ_ONLY");
  const db = await createSupabaseServerClient();
  const { data, error } = await db.rpc("publish_ai_settings", { p_workspace_id: ctx.workspace.id });
  if (error || !data) return fail(error ? (error.hint === "NOT_FOUND" ? "NOT_FOUND" : rpcError(error)) : "INTERNAL");
  return ok({ versionNumber: data.version_number });
}

export async function activateAiSettingsVersion(ctx: WorkspaceContext, versionId: string): Promise<ActionResult<null>> {
  if (!ctx.canWrite) return fail("WORKSPACE_READ_ONLY");
  const db = await createSupabaseServerClient();
  const { error } = await db.rpc("activate_ai_settings_version", {
    p_workspace_id: ctx.workspace.id,
    p_version_id: versionId,
  });
  if (error) return fail(error.hint === "NOT_FOUND" ? "NOT_FOUND" : rpcError(error));
  return ok(null);
}

// ---------------------------------------------------------------------------
// Knowledge base
// ---------------------------------------------------------------------------
export type KnowledgeEntry = Pick<
  Tables<"knowledge_entries">,
  "id" | "locale" | "question" | "answer" | "tags" | "is_active" | "updated_at"
>;

export async function listKnowledge(ctx: WorkspaceContext): Promise<KnowledgeEntry[]> {
  const db = await createSupabaseServerClient();
  const { data, error } = await db
    .from("knowledge_entries")
    .select("id, locale, question, answer, tags, is_active, updated_at")
    .eq("workspace_id", ctx.workspace.id)
    .order("updated_at", { ascending: false })
    .limit(200);
  if (error) throw new Error(`failed to load knowledge: ${error.code}`);
  return data;
}

export async function saveKnowledge(
  ctx: WorkspaceContext,
  id: string | null,
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  if (!ctx.canWrite) return fail("WORKSPACE_READ_ONLY");
  const parsed = knowledgeSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_FAILED", { fieldErrors: toFieldErrors(parsed.error) });
  const v = parsed.data;
  const row = { locale: v.locale, question: v.question, answer: v.answer, tags: v.tags, is_active: v.isActive };
  const db = await createSupabaseServerClient();
  const res = id
    ? await db
        .from("knowledge_entries")
        .update(row)
        .eq("workspace_id", ctx.workspace.id)
        .eq("id", id)
        .select("id")
        .single()
    : await db
        .from("knowledge_entries")
        .insert({ ...row, workspace_id: ctx.workspace.id })
        .select("id")
        .single();
  if (res.error) return fail(res.error.code === "PGRST116" ? "NOT_FOUND" : rpcError(res.error));
  return ok({ id: res.data.id });
}

export async function deleteKnowledge(ctx: WorkspaceContext, id: string): Promise<ActionResult<null>> {
  if (!ctx.canWrite) return fail("WORKSPACE_READ_ONLY");
  const db = await createSupabaseServerClient();
  const { error, count } = await db
    .from("knowledge_entries")
    .delete({ count: "exact" })
    .eq("workspace_id", ctx.workspace.id)
    .eq("id", id);
  if (error) return fail(rpcError(error));
  return count ? ok(null) : fail("NOT_FOUND");
}

// ---------------------------------------------------------------------------
// Approvals
// ---------------------------------------------------------------------------
export type ApprovalItem = {
  id: string;
  action: "create_appointment" | "cancel_appointment" | "manual_quote";
  status: Tables<"approval_requests">["status"];
  clientId: string;
  clientName: string;
  conversationId: string | null;
  appointmentId: string | null;
  appointmentStartAt: string | null;
  createdAt: string;
  expiresAt: string;
  /** Pending but past its expiry (computed on the server at read time). */
  expired: boolean;
};

export async function listApprovals(
  ctx: WorkspaceContext,
  opts: { pendingOnly?: boolean; now?: Date } = {},
): Promise<ApprovalItem[]> {
  const now = (opts.now ?? new Date()).getTime();
  const db = await createSupabaseServerClient();
  let q = db
    .from("approval_requests")
    .select(
      "id, action, status, client_id, conversation_id, appointment_id, created_at, expires_at, client:clients(full_name, preferred_name), appointment:appointments(start_at)",
    )
    .eq("workspace_id", ctx.workspace.id)
    .order("created_at", { ascending: false })
    .limit(50);
  if (opts.pendingOnly) q = q.eq("status", "pending");
  const { data, error } = await q;
  if (error) throw new Error(`failed to load approvals: ${error.code}`);
  return data.map((r) => ({
    id: r.id,
    action: r.action as ApprovalItem["action"],
    status: r.status,
    clientId: r.client_id,
    clientName: r.client?.preferred_name || r.client?.full_name || "",
    conversationId: r.conversation_id,
    appointmentId: r.appointment_id,
    appointmentStartAt: r.appointment?.start_at ?? null,
    createdAt: r.created_at,
    expiresAt: r.expires_at,
    expired: r.status === "pending" && new Date(r.expires_at).getTime() < now,
  }));
}

export async function countPendingApprovals(ctx: WorkspaceContext): Promise<number> {
  const db = await createSupabaseServerClient();
  const { count, error } = await db
    .from("approval_requests")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", ctx.workspace.id)
    .eq("status", "pending")
    .gt("expires_at", new Date().toISOString());
  if (error) throw new Error(`failed to count approvals: ${error.code}`);
  return count ?? 0;
}

export async function decideApproval(
  ctx: WorkspaceContext,
  requestId: string,
  approve: boolean,
): Promise<ActionResult<null>> {
  if (!ctx.canWrite) return fail("WORKSPACE_READ_ONLY");
  const db = await createSupabaseServerClient();
  const { error } = await db.rpc("decide_approval_request", { p_request_id: requestId, p_approve: approve });
  if (error) return fail(rpcError(error));
  kickWorkers(); // the confirmation (or nothing, when rejected) goes out now
  return ok(null);
}

// ---------------------------------------------------------------------------
// Conversation control and AI state
// ---------------------------------------------------------------------------
export type ConversationAiState = {
  aiEnabled: boolean;
  autonomyMode: Tables<"ai_setting_versions">["autonomy_mode"] | null;
  controlMode: "ai" | "human" | "paused";
  draft: { runId: string; text: string } | null;
  lastHandoffReason: string | null;
};

export async function getConversationAiState(
  ctx: WorkspaceContext,
  conversationId: string,
): Promise<ConversationAiState | null> {
  const db = await createSupabaseServerClient();
  const [conv, settings] = await Promise.all([
    db
      .from("conversations")
      .select("control_mode, ai_draft_run_id")
      .eq("workspace_id", ctx.workspace.id)
      .eq("id", conversationId)
      .maybeSingle(),
    getAiSettings(ctx),
  ]);
  if (conv.error || !conv.data) return null;
  const [draft, lastRun] = await Promise.all([
    conv.data.ai_draft_run_id
      ? db.from("ai_runs").select("id, draft_reply").eq("id", conv.data.ai_draft_run_id).maybeSingle()
      : Promise.resolve({ data: null }),
    db
      .from("ai_runs")
      .select("handoff_reason")
      .eq("conversation_id", conversationId)
      .not("handoff_reason", "is", null)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  const mode = settings.active?.autonomy_mode ?? null;
  return {
    aiEnabled: !!mode && mode !== "disabled",
    autonomyMode: mode,
    controlMode: conv.data.control_mode,
    draft: draft.data?.draft_reply ? { runId: draft.data.id, text: draft.data.draft_reply } : null,
    lastHandoffReason: conv.data.control_mode === "paused" ? (lastRun.data?.handoff_reason ?? null) : null,
  };
}

export async function setConversationControl(
  ctx: WorkspaceContext,
  conversationId: string,
  mode: "ai" | "human",
): Promise<ActionResult<null>> {
  if (!ctx.canWrite) return fail("WORKSPACE_READ_ONLY");
  const db = await createSupabaseServerClient();
  const { error } = await db.rpc("set_conversation_control_mode", {
    p_conversation_id: conversationId,
    p_mode: mode,
  });
  if (error) return fail(rpcError(error));
  return ok(null);
}

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------
export type RecentRun = Pick<
  Tables<"ai_runs">,
  "id" | "conversation_id" | "mode" | "status" | "handoff_reason" | "error_code" | "tool_calls" | "created_at"
>;

export async function listRecentRuns(ctx: WorkspaceContext): Promise<RecentRun[]> {
  const db = await createSupabaseServerClient();
  const { data, error } = await db
    .from("ai_runs")
    .select("id, conversation_id, mode, status, handoff_reason, error_code, tool_calls, created_at")
    .eq("workspace_id", ctx.workspace.id)
    .order("created_at", { ascending: false })
    .limit(15);
  if (error) throw new Error(`failed to load runs: ${error.code}`);
  return data;
}
