import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getServerEnv } from "@/config/server-env";
import {
  sendInstagram,
  sendLine,
  sendWhatsApp,
  type Channel,
  type HttpFetch,
  type NormalizedEvent,
  type SendRequest,
  type SendResult,
} from "@/integrations/messaging";
import { runRegisteredJobs } from "@/lib/jobs";
import { logger } from "@/lib/logger";
import type { Database } from "@/types/database";
import { openCredentials } from "./credentials";

/**
 * Async messaging pipeline (ADR-0004, docs/MESSAGING_INTEGRATIONS.md §4). Webhooks store normalised events in
 * `webhook_events` before answering; workers claim events and outbound jobs with SKIP LOCKED and retry with backoff.
 * Runs with the service role. Logs carry ids and codes only — never message bodies or credentials.
 */
type Db = SupabaseClient<Database>;
const log = logger.child({ module: "messaging.pipeline" });

/** Stores events (deduplicated by provider id). Returns how many were new. */
export async function storeWebhookEvents(
  db: Db,
  provider: Channel,
  connectionId: string | null,
  events: NormalizedEvent[],
): Promise<number> {
  if (!events.length) return 0;
  const { data, error } = await db
    .from("webhook_events")
    .upsert(
      events.map((e) => ({
        provider,
        external_event_id: e.externalEventId,
        channel_connection_id: connectionId,
        payload: e as unknown as Database["public"]["Tables"]["webhook_events"]["Insert"]["payload"],
        signature_valid: true,
      })),
      { onConflict: "provider,external_event_id", ignoreDuplicates: true },
    )
    .select("id");
  if (error) throw new Error(`failed to store webhook events: ${error.code}`);
  return data.length;
}

/** Resolves the connection for an event by provider account id when the webhook URL does not carry it (Meta). */
async function connectionFor(db: Db, provider: Channel, accountId: string, hinted: string | null) {
  const query = db.from("channel_connections").select("id, status").eq("channel", provider);
  const { data, error } = hinted
    ? await query.eq("id", hinted).maybeSingle()
    : await query.eq("external_account_id", accountId).maybeSingle();
  if (error) throw new Error(`connection lookup failed: ${error.code}`);
  return data && data.status !== "disconnected" && data.status !== "revoked" ? data.id : null;
}

export async function processWebhookEvents(db: Db, limit = 20): Promise<{ processed: number; failed: number }> {
  const { data: claimed, error } = await db.rpc("claim_webhook_events", { p_limit: limit });
  if (error) throw new Error(`claim webhook events failed: ${error.code}`);
  let processed = 0;
  let failed = 0;
  for (const row of claimed ?? []) {
    const event = row.payload as unknown as NormalizedEvent;
    let errorCode: string | null = null;
    try {
      const connectionId = await connectionFor(db, row.provider, event.accountId, row.channel_connection_id);
      if (!connectionId) {
        errorCode = "UNKNOWN_CONNECTION";
      } else if (event.kind === "message") {
        const r = await db.rpc("ingest_inbound_message", {
          p_connection_id: connectionId,
          p_external_user_id: event.externalUserId,
          p_profile_name: event.profileName ?? "",
          p_provider_message_id: event.providerMessageId,
          p_sent_at: event.sentAt,
          p_content_type: event.contentType,
          p_body: event.text ?? "",
        });
        if (r.error) errorCode = `INGEST_${r.error.code}`;
      } else if (event.kind === "status") {
        const r = await db.rpc("record_delivery_status", {
          p_connection_id: connectionId,
          p_provider_message_id: event.providerMessageId,
          p_status: event.status,
          ...(event.errorCode ? { p_error_code: event.errorCode } : {}),
        });
        if (r.error) errorCode = `STATUS_${r.error.code}`;
      } else if (event.kind === "follow" || event.kind === "unfollow") {
        // LINE: an unfollow is an opt-out from proactive messages; following again lifts it.
        const r = await db.rpc("set_identity_opt_out", {
          p_connection_id: connectionId,
          p_external_user_id: event.externalUserId,
          p_opted_out: event.kind === "unfollow",
        });
        if (r.error) errorCode = `OPT_OUT_${r.error.code}`;
      }
    } catch (e) {
      errorCode = e instanceof Error ? e.message.slice(0, 80) : "UNKNOWN";
    }
    await db.rpc("finish_webhook_event", {
      p_id: row.id,
      p_ok: errorCode === null,
      ...(errorCode ? { p_error: errorCode } : {}),
    });
    if (errorCode) {
      failed += 1;
      log.warn({ webhookEventId: row.id, provider: row.provider, code: errorCode }, "webhook event failed");
    } else processed += 1;
  }
  return { processed, failed };
}

export type Senders = {
  fetcher?: HttpFetch;
  /** Sandbox never leaves the process. */
  sandbox?: () => SendResult;
};

export async function processOutboundJobs(db: Db, workerId: string, deps: Senders = {}, limit = 20) {
  const { data: jobs, error } = await db.rpc("claim_outbound_jobs", { p_worker: workerId, p_limit: limit });
  if (error) throw new Error(`claim outbound jobs failed: ${error.code}`);
  let sent = 0;
  let failed = 0;
  for (const job of jobs ?? []) {
    const result = await sendJob(db, job, deps).catch((e): SendResult => ({
      ok: false,
      code: e instanceof Error ? e.message.slice(0, 80) : "UNKNOWN",
      retryable: true,
    }));
    if (result.ok) {
      await db.rpc("complete_outbound_job", { p_job_id: job.id, p_provider_message_id: result.providerMessageId });
      sent += 1;
    } else {
      await db.rpc("fail_outbound_job", { p_job_id: job.id, p_error_code: result.code, p_retryable: result.retryable });
      failed += 1;
      log.warn({ jobId: job.id, code: result.code, retryable: result.retryable }, "outbound job failed");
    }
  }
  return { sent, failed };
}

async function sendJob(
  db: Db,
  job: Database["public"]["Tables"]["outbound_message_jobs"]["Row"],
  deps: Senders,
): Promise<SendResult> {
  const [msg, conn, conv] = await Promise.all([
    db.from("messages").select("body, content_type, media").eq("id", job.message_id).single(),
    db
      .from("channel_connections")
      .select("channel, status, external_account_id, credentials_ciphertext, credentials_key_id")
      .eq("id", job.channel_connection_id)
      .single(),
    db.from("conversations").select("client_identity_id").eq("id", job.conversation_id).single(),
  ]);
  if (msg.error || conn.error || conv.error) return { ok: false, code: "JOB_CONTEXT_MISSING", retryable: false };
  if (conn.data.status !== "connected") return { ok: false, code: "CHANNEL_NOT_CONNECTED", retryable: false };
  const identity = await db
    .from("client_identities")
    .select("external_user_id")
    .eq("id", conv.data.client_identity_id)
    .single();
  if (identity.error) return { ok: false, code: "IDENTITY_MISSING", retryable: false };

  const req = {
    accountId: conn.data.external_account_id,
    credentials: openCredentials(conn.data.credentials_ciphertext as string | null, conn.data.credentials_key_id),
    to: identity.data.external_user_id,
    text: msg.data.body ?? "",
    idempotencyKey: job.idempotency_key,
    template: msg.data.content_type === "template" ? templateOf(msg.data.media) : undefined,
  };
  if (msg.data.content_type === "template" && (conn.data.channel !== "whatsapp" || !req.template))
    return { ok: false, code: "TEMPLATE_INVALID", retryable: false };
  const version = getServerEnv().META_GRAPH_API_VERSION;
  switch (conn.data.channel) {
    case "sandbox":
      if (getServerEnv().MESSAGING_SANDBOX_ENABLED !== "true")
        return { ok: false, code: "SANDBOX_DISABLED", retryable: false };
      return deps.sandbox?.() ?? { ok: true, providerMessageId: `sandbox:${job.id}` };
    case "line":
      return sendLine(req, deps.fetcher);
    case "whatsapp":
      return sendWhatsApp(req, version, deps.fetcher);
    case "instagram":
      return sendInstagram(req, version, deps.fetcher);
  }
}

function templateOf(media: unknown): SendRequest["template"] {
  const t = (media as { template?: { name?: unknown; language?: unknown; params?: unknown } } | null)?.template;
  if (!t || typeof t.name !== "string" || typeof t.language !== "string" || !Array.isArray(t.params)) return undefined;
  return { name: t.name, language: t.language, params: t.params.map(String) };
}

/**
 * One worker tick: inbound first (so replies see fresh windows), then registered jobs (AI turns), then outbound.
 * `inline` ticks run right after a user action and do not wait for debounce windows.
 */
export async function runMessagingWorkers(
  db: Db,
  workerId: string,
  deps: Senders = {},
  opts: { inline?: boolean } = {},
) {
  const inbound = await processWebhookEvents(db);
  const produced = await runRegisteredJobs(db, workerId, { inline: opts.inline ?? false });
  const outbound = await processOutboundJobs(db, workerId, deps);
  return { inbound, produced, outbound };
}
