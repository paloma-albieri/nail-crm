import "server-only";
import { getPublicEnv } from "@/config/env";
import { getServerEnv } from "@/config/server-env";
import type { HttpFetch } from "@/integrations/messaging";
import { logger } from "@/lib/logger";
import { fail, ok, type ActionResult } from "@/lib/result";
import { createSupabaseServerClient } from "@/lib/supabase/server";
// eslint-disable-next-line no-restricted-imports -- connections are written only here, after ctx.canWrite, with credentials encrypted in the app; users have no write grant
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { toFieldErrors } from "@/lib/validation";
import type { WorkspaceContext } from "@/modules/workspaces";
import { lineConnectSchema } from "../schemas";
import { credentialsConfigured, sealCredentials } from "./credentials";

/**
 * Channel connections (D-06: each professional connects her own accounts). Credentials are encrypted in the app and
 * written with the service role after the workspace write check; users can read status but never credentials.
 */
const log = logger.child({ module: "messaging.connections" });

export type ChannelConnection = {
  id: string;
  channel: "whatsapp" | "instagram" | "line" | "sandbox";
  status: "pending" | "connected" | "degraded" | "disconnected" | "revoked";
  displayHandle: string | null;
  lastError: string | null;
  monthlyQuota: number | null;
  quotaUsed: number | null;
  webhookUrl: string | null;
};

export function sandboxEnabled(): boolean {
  return getServerEnv().MESSAGING_SANDBOX_ENABLED === "true";
}

function webhookUrl(channel: ChannelConnection["channel"], id: string): string | null {
  const base = getPublicEnv().NEXT_PUBLIC_APP_URL.replace(/\/$/, "");
  if (channel === "line") return `${base}/api/webhooks/line/${id}`;
  return null;
}

export async function listConnections(ctx: WorkspaceContext): Promise<ChannelConnection[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("channel_connections")
    .select("id, channel, status, display_handle, last_error, monthly_quota, quota_used")
    .eq("workspace_id", ctx.workspace.id)
    .not("status", "in", "(disconnected,revoked)")
    .order("created_at");
  if (error) throw new Error(`failed to load connections: ${error.code}`);
  return data.map((c) => ({
    id: c.id,
    channel: c.channel,
    status: c.status,
    displayHandle: c.display_handle,
    lastError: c.last_error,
    monthlyQuota: c.monthly_quota,
    quotaUsed: c.quota_used,
    webhookUrl: webhookUrl(c.channel, c.id),
  }));
}

async function audit(ctx: WorkspaceContext, action: string, connectionId: string) {
  const db = createSupabaseServiceClient();
  await db.from("audit_logs").insert({
    workspace_id: ctx.workspace.id,
    actor_type: "user",
    actor_id: ctx.user.id,
    action,
    target_type: "channel_connection",
    target_id: connectionId,
  });
}

/** Creates or re-activates the connection row for this provider account (one account → one workspace). */
async function upsertConnection(
  ctx: WorkspaceContext,
  row: {
    channel: ChannelConnection["channel"];
    externalAccountId: string;
    displayHandle: string | null;
    sealed: { ciphertext: string; keyId: string } | null;
  },
): Promise<ActionResult<{ id: string }>> {
  const db = createSupabaseServiceClient();
  const existing = await db
    .from("channel_connections")
    .select("id, workspace_id")
    .eq("channel", row.channel)
    .eq("external_account_id", row.externalAccountId)
    .maybeSingle();
  if (existing.error) return fail("INTERNAL");
  if (existing.data && existing.data.workspace_id !== ctx.workspace.id) return fail("ACCOUNT_IN_USE");
  const values = {
    status: "connected" as const,
    display_handle: row.displayHandle,
    credentials_ciphertext: row.sealed?.ciphertext ?? null,
    credentials_key_id: row.sealed?.keyId ?? null,
    last_error: null,
    last_health_check_at: new Date().toISOString(),
  };
  const result = existing.data
    ? await db.from("channel_connections").update(values).eq("id", existing.data.id).select("id").single()
    : await db
        .from("channel_connections")
        .insert({
          ...values,
          workspace_id: ctx.workspace.id,
          channel: row.channel,
          external_account_id: row.externalAccountId,
        })
        .select("id")
        .single();
  if (result.error) {
    // 23505 on the one-per-channel index: another account of this channel is already connected.
    if (result.error.code === "23505") return fail("CONFLICT");
    log.error({ code: result.error.code, channel: row.channel }, "connection write failed");
    return fail("INTERNAL");
  }
  await audit(ctx, "channel.connected", result.data.id);
  return ok({ id: result.data.id });
}

export async function connectSandbox(ctx: WorkspaceContext): Promise<ActionResult<{ id: string }>> {
  if (!ctx.canWrite) return fail("WORKSPACE_READ_ONLY");
  if (!sandboxEnabled()) return fail("SANDBOX_DISABLED");
  return upsertConnection(ctx, {
    channel: "sandbox",
    externalAccountId: `sandbox-${ctx.workspace.id}`,
    displayHandle: "Sandbox",
    sealed: null,
  });
}

/**
 * LINE: the professional pastes the channel secret and a long-lived channel access token from LINE Developers.
 * The token is checked against the bot info endpoint, whose `userId` is the webhook `destination`.
 */
export async function connectLine(
  ctx: WorkspaceContext,
  input: unknown,
  fetcher: HttpFetch = fetch,
): Promise<ActionResult<{ id: string }>> {
  if (!ctx.canWrite) return fail("WORKSPACE_READ_ONLY");
  const parsed = lineConnectSchema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION_FAILED", { fieldErrors: toFieldErrors(parsed.error) });
  if (!credentialsConfigured()) return fail("INTERNAL");
  const res = await fetcher("https://api.line.me/v2/bot/info", {
    headers: { authorization: `Bearer ${parsed.data.channelAccessToken}` },
  }).catch(() => null);
  if (!res) return fail("INTERNAL", { retryable: true });
  if (!res.ok) {
    if (res.status === 401) return fail("VALIDATION_FAILED", { fieldErrors: { channelAccessToken: ["lineToken"] } });
    return fail("PROVIDER_REJECTED", { retryable: res.status >= 500 });
  }
  const info = (await res.json().catch(() => ({}))) as { userId?: string; basicId?: string; displayName?: string };
  if (!info.userId) return fail("PROVIDER_REJECTED");
  return upsertConnection(ctx, {
    channel: "line",
    externalAccountId: info.userId,
    displayHandle: (info.basicId ?? info.displayName ?? "LINE").slice(0, 120),
    sealed: sealCredentials({
      channelSecret: parsed.data.channelSecret,
      channelAccessToken: parsed.data.channelAccessToken,
    }),
  });
}

export async function disconnectChannel(ctx: WorkspaceContext, connectionId: string): Promise<ActionResult<null>> {
  if (!ctx.canWrite) return fail("WORKSPACE_READ_ONLY");
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.rpc("disconnect_channel", { p_connection_id: connectionId });
  if (error) return fail(error.code === "P0002" ? "NOT_FOUND" : "INTERNAL");
  return ok(null);
}
