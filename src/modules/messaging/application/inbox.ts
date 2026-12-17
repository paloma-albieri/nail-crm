import "server-only";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { WorkspaceContext } from "@/modules/workspaces";
import { evaluateMessagingPolicy, type PolicyDecision } from "../domain/policy";

export type ConversationSummary = {
  id: string;
  channel: "whatsapp" | "instagram" | "line" | "sandbox";
  status: "open" | "waiting_for_customer" | "waiting_for_professional" | "resolved" | "archived";
  clientId: string;
  clientName: string;
  lastMessageAt: string | null;
  preview: string | null;
  unread: number;
};

export type InboxFilter = "active" | "unread" | "resolved";

type ConvRow = {
  id: string;
  channel: ConversationSummary["channel"];
  status: ConversationSummary["status"];
  client_id: string;
  last_message_at: string | null;
  last_message_preview: string | null;
  unread_count: number;
  client: { full_name: string; preferred_name: string | null } | null;
};

const COLUMNS =
  "id, channel, status, client_id, last_message_at, last_message_preview, unread_count, client:clients!conversations_client_fk(full_name, preferred_name)";

const toSummary = (r: ConvRow): ConversationSummary => ({
  id: r.id,
  channel: r.channel,
  status: r.status,
  clientId: r.client_id,
  clientName: r.client?.preferred_name || r.client?.full_name || "—",
  lastMessageAt: r.last_message_at,
  preview: r.last_message_preview,
  unread: r.unread_count,
});

export async function listConversations(
  ctx: WorkspaceContext,
  filter: InboxFilter = "active",
): Promise<ConversationSummary[]> {
  const supabase = await createSupabaseServerClient();
  let q = supabase
    .from("conversations")
    .select(COLUMNS)
    .eq("workspace_id", ctx.workspace.id)
    .order("last_message_at", { ascending: false, nullsFirst: false })
    .limit(100);
  if (filter === "resolved") q = q.eq("status", "resolved");
  else q = q.not("status", "in", "(resolved,archived)");
  if (filter === "unread") q = q.gt("unread_count", 0);
  const { data, error } = await q;
  if (error) throw new Error(`failed to load conversations: ${error.code}`);
  return (data as unknown as ConvRow[]).map(toSummary);
}

export async function countUnreadConversations(ctx: WorkspaceContext): Promise<number> {
  const supabase = await createSupabaseServerClient();
  const { count, error } = await supabase
    .from("conversations")
    .select("id", { count: "exact", head: true })
    .eq("workspace_id", ctx.workspace.id)
    .gt("unread_count", 0)
    .not("status", "in", "(resolved,archived)");
  if (error) throw new Error(`failed to count conversations: ${error.code}`);
  return count ?? 0;
}

export type ThreadMessage = {
  id: string;
  direction: "inbound" | "outbound";
  author: "client" | "professional" | "ai" | "system";
  contentType: "text" | "image" | "template" | "system" | "unsupported";
  body: string | null;
  deliveryStatus: "queued" | "sent" | "delivered" | "read" | "failed" | null;
  errorCode: string | null;
  createdAt: string;
};

export type ConversationDetail = ConversationSummary & {
  windowExpiresAt: string | null;
  connectionStatus: "pending" | "connected" | "degraded" | "disconnected" | "revoked";
  policy: PolicyDecision;
  messages: ThreadMessage[];
};

export async function getConversation(
  ctx: WorkspaceContext,
  id: string,
  now = new Date(),
): Promise<ConversationDetail | null> {
  const supabase = await createSupabaseServerClient();
  const conv = await supabase
    .from("conversations")
    .select(`${COLUMNS}, service_window_expires_at, channel_connection_id`)
    .eq("workspace_id", ctx.workspace.id)
    .eq("id", id)
    .maybeSingle();
  if (conv.error) {
    if (conv.error.code === "22P02") return null;
    throw new Error(`failed to load conversation: ${conv.error.code}`);
  }
  if (!conv.data) return null;
  const row = conv.data as unknown as ConvRow & {
    service_window_expires_at: string | null;
    channel_connection_id: string;
  };
  const [conn, msgs, marketing] = await Promise.all([
    supabase
      .from("channel_connections")
      .select("status, monthly_quota, quota_used")
      .eq("id", row.channel_connection_id)
      .single(),
    supabase
      .from("messages")
      .select("id, direction, author_type, content_type, body, delivery_status, error_code, created_at")
      .eq("workspace_id", ctx.workspace.id)
      .eq("conversation_id", id)
      .order("created_at", { ascending: false })
      .limit(100),
    supabase.rpc("has_consent", {
      p_workspace_id: ctx.workspace.id,
      p_client_id: row.client_id,
      p_purpose: "messaging_marketing",
    }),
  ]);
  if (conn.error || msgs.error || marketing.error) throw new Error("failed to load conversation details");
  const quotaRemaining =
    conn.data.monthly_quota !== null && conn.data.quota_used !== null
      ? conn.data.monthly_quota - conn.data.quota_used
      : null;
  return {
    ...toSummary(row),
    windowExpiresAt: row.service_window_expires_at,
    connectionStatus: conn.data.status,
    policy: evaluateMessagingPolicy({
      channel: row.channel,
      purpose: "reply",
      connectionStatus: conn.data.status,
      windowExpiresAt: row.service_window_expires_at ? new Date(row.service_window_expires_at) : null,
      now,
      optedOut: false,
      marketingConsent: marketing.data === true,
      quotaRemaining,
    }),
    messages: msgs.data
      .map((m) => ({
        id: m.id,
        direction: m.direction,
        author: m.author_type,
        contentType: m.content_type,
        body: m.body,
        deliveryStatus: m.delivery_status,
        errorCode: m.error_code,
        createdAt: m.created_at,
      }))
      .reverse(),
  };
}

/** Conversations of one client (client page). */
export async function listClientConversations(ctx: WorkspaceContext, clientId: string): Promise<ConversationSummary[]> {
  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from("conversations")
    .select(COLUMNS)
    .eq("workspace_id", ctx.workspace.id)
    .eq("client_id", clientId)
    .order("last_message_at", { ascending: false, nullsFirst: false });
  if (error) throw new Error(`failed to load client conversations: ${error.code}`);
  return (data as unknown as ConvRow[]).map(toSummary);
}
