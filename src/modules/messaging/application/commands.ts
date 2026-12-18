import "server-only";
import { after } from "next/server";
import { logger } from "@/lib/logger";
import { fail, ok, type ActionResult, type ErrorCode } from "@/lib/result";
import { createSupabaseServerClient } from "@/lib/supabase/server";
// eslint-disable-next-line no-restricted-imports -- worker kick after a send and the sandbox simulator (env-gated); never reads user data for display
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { toFieldErrors } from "@/lib/validation";
import type { WorkspaceContext } from "@/modules/workspaces";
import { sendMessageSchema, simulateInboundSchema } from "../schemas";
import { sandboxEnabled } from "./connections";
import { getConversation } from "./inbox";
import { runMessagingWorkers } from "./pipeline";

const log = logger.child({ module: "messaging" });

/** Delivers queued work right after the response; the cron worker is the safety net. */
/**
 * Runs one worker tick after the response is sent (inbound → AI turns → automations → outbound). Used after user
 * actions so replies and automation messages go out without waiting for the cron. Request scope only.
 */
export function kickWorkers() {
  after(async () => {
    try {
      await runMessagingWorkers(createSupabaseServiceClient(), "inline", {}, { inline: true });
    } catch (e) {
      log.warn({ code: e instanceof Error ? e.message.slice(0, 60) : "UNKNOWN" }, "inline worker run failed");
    }
  });
}

function rpcError(error: { code: string; hint?: string | null }): ErrorCode {
  if (error.code === "P0001" && (error.hint === "WINDOW_CLOSED" || error.hint === "CHANNEL_NOT_CONNECTED"))
    return error.hint;
  if (error.code === "P0002") return "NOT_FOUND";
  if (error.code === "42501") return "FORBIDDEN";
  if (error.code === "22023") return "VALIDATION_FAILED";
  return "INTERNAL";
}

/** Manual reply by the professional. Policy first (clear error), the database re-checks, then the job is queued. */
export async function sendMessage(
  ctx: WorkspaceContext,
  conversationId: string,
  input: unknown,
): Promise<ActionResult<{ messageId: string }>> {
  if (!ctx.canWrite) return fail("WORKSPACE_READ_ONLY");
  const parsed = sendMessageSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_FAILED", { fieldErrors: toFieldErrors(parsed.error) });
  const conv = await getConversation(ctx, conversationId);
  if (!conv) return fail("NOT_FOUND");
  if (!conv.policy.allowed) return fail(conv.policy.reason);
  if (conv.channel === "instagram" && Buffer.byteLength(parsed.data.body, "utf8") > 1000) {
    return fail("VALIDATION_FAILED", { fieldErrors: { body: ["tooLong"] } });
  }
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.rpc("send_manual_message", {
    p_conversation_id: conversationId,
    p_body: parsed.data.body,
    p_idempotency_key: parsed.data.idempotencyKey,
  });
  if (error || !data) {
    const code = error ? rpcError(error) : "INTERNAL";
    if (code === "INTERNAL") log.error({ code: error?.code }, "send_manual_message failed");
    return fail(code);
  }
  kickWorkers();
  return ok({ messageId: data.id });
}

export async function markConversationRead(ctx: WorkspaceContext, conversationId: string): Promise<ActionResult<null>> {
  void ctx;
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("mark_conversation_read", { p_conversation_id: conversationId });
  return error ? fail(rpcError(error)) : ok(null);
}

export async function setConversationResolved(
  ctx: WorkspaceContext,
  conversationId: string,
  resolved: boolean,
): Promise<ActionResult<null>> {
  if (!ctx.canWrite) return fail("WORKSPACE_READ_ONLY");
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("set_conversation_status", {
    p_conversation_id: conversationId,
    p_status: resolved ? "resolved" : "open",
  });
  return error ? fail(rpcError(error)) : ok(null);
}

/**
 * Sandbox only: simulates a client writing to the professional. Never available in production.
 */
export async function simulateInbound(
  ctx: WorkspaceContext,
  input: unknown,
): Promise<ActionResult<{ redirectTo: string }>> {
  if (!ctx.canWrite) return fail("WORKSPACE_READ_ONLY");
  if (!sandboxEnabled()) return fail("SANDBOX_DISABLED");
  const parsed = simulateInboundSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_FAILED", { fieldErrors: toFieldErrors(parsed.error) });
  const db = createSupabaseServiceClient();
  const conn = await db
    .from("channel_connections")
    .select("id, external_account_id")
    .eq("workspace_id", ctx.workspace.id)
    .eq("channel", "sandbox")
    .eq("status", "connected")
    .maybeSingle();
  if (conn.error) return fail("INTERNAL");
  if (!conn.data) return fail("CHANNEL_NOT_CONNECTED");
  const id = crypto.randomUUID();
  const personas = { "1": "Cliente Teste 1", "2": "Cliente Teste 2", "3": "Cliente Teste 3" } as const;
  // Same ingestion function the webhook worker uses (identity resolution, dedupe, window), called synchronously so
  // the simulator can open the conversation right away.
  const ingested = await db.rpc("ingest_inbound_message", {
    p_connection_id: conn.data.id,
    p_external_user_id: `sandbox-user-${parsed.data.persona}`,
    p_profile_name: personas[parsed.data.persona],
    p_provider_message_id: `sandbox:${id}`,
    p_sent_at: new Date().toISOString(),
    p_content_type: "text",
    p_body: parsed.data.text,
  });
  if (ingested.error || !ingested.data) return fail("INTERNAL");
  kickWorkers(); // lets an AI receptionist answer the simulated message right away
  const msg = await db.from("messages").select("conversation_id").eq("id", ingested.data).single();
  return ok({ redirectTo: msg.data ? `/app/inbox/${msg.data.conversation_id}` : "/app/inbox" });
}
