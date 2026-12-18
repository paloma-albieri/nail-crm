import "server-only";
import { timingSafeEqual } from "node:crypto";
import { getServerEnv } from "@/config/server-env";
import {
  normalizeInstagram,
  normalizeLine,
  normalizeWhatsApp,
  verifyLineSignature,
  verifyMetaSignature,
  type Channel,
  type NormalizedEvent,
} from "@/integrations/messaging";
import { logger } from "@/lib/logger";
// eslint-disable-next-line no-restricted-imports -- webhook and worker entry points (no user session)
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { openCredentials } from "./credentials";
import { runMessagingWorkers, storeWebhookEvents } from "./pipeline";

/**
 * Webhook entry points. Order: read the raw body → verify the signature (constant time) → store normalised events
 * (dedupe) → 200 → process asynchronously. Invalid signatures get 401 and a security audit entry, nothing is stored.
 */
const log = logger.child({ module: "messaging.webhooks" });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type WebhookOutcome = { status: number; stored: number };

async function securityEvent(provider: Channel, reason: string, workspaceId: string | null) {
  log.warn({ provider, reason }, "webhook rejected");
  await createSupabaseServiceClient()
    .from("audit_logs")
    .insert({
      workspace_id: workspaceId,
      actor_type: "system",
      action: "security.webhook_rejected",
      target_type: "webhook",
      metadata: { provider, reason },
    })
    .then(() => undefined);
}

function parse(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export async function handleLineWebhook(
  connectionId: string,
  raw: string,
  signature: string | null,
): Promise<WebhookOutcome> {
  if (!UUID.test(connectionId)) return { status: 404, stored: 0 };
  const db = createSupabaseServiceClient();
  const conn = await db
    .from("channel_connections")
    .select("id, workspace_id, status, external_account_id, credentials_ciphertext, credentials_key_id")
    .eq("id", connectionId)
    .eq("channel", "line")
    .maybeSingle();
  if (conn.error) throw new Error(`connection lookup failed: ${conn.error.code}`);
  if (!conn.data || conn.data.status === "disconnected" || conn.data.status === "revoked")
    return { status: 404, stored: 0 };
  const creds = openCredentials(conn.data.credentials_ciphertext as string | null, conn.data.credentials_key_id);
  if (!creds.channelSecret || !verifyLineSignature(raw, signature, creds.channelSecret)) {
    await securityEvent("line", "bad_signature", conn.data.workspace_id);
    return { status: 401, stored: 0 };
  }
  const payload = parse(raw);
  // LINE's "Verify" button sends an empty events array: acknowledge it.
  const accountId = conn.data.external_account_id;
  const events = normalizeLine(payload).filter((e) => e.accountId === accountId);
  const stored = await storeWebhookEvents(db, "line", conn.data.id, events);
  return { status: 200, stored };
}

async function handleMeta(
  provider: "whatsapp" | "instagram",
  raw: string,
  signature: string | null,
  secret: string | undefined,
  normalize: (p: unknown) => NormalizedEvent[],
): Promise<WebhookOutcome> {
  if (!secret) return { status: 503, stored: 0 };
  if (!verifyMetaSignature(raw, signature, secret)) {
    await securityEvent(provider, "bad_signature", null);
    return { status: 401, stored: 0 };
  }
  // The connection is resolved per event from the account id when the worker processes it.
  const stored = await storeWebhookEvents(createSupabaseServiceClient(), provider, null, normalize(parse(raw)));
  return { status: 200, stored };
}

export const handleWhatsAppWebhook = (raw: string, signature: string | null) =>
  handleMeta("whatsapp", raw, signature, getServerEnv().META_APP_SECRET, normalizeWhatsApp);

export const handleInstagramWebhook = (raw: string, signature: string | null) =>
  handleMeta("instagram", raw, signature, getServerEnv().INSTAGRAM_APP_SECRET, normalizeInstagram);

/** Meta subscription check: GET ?hub.mode=subscribe&hub.verify_token=…&hub.challenge=… */
export function metaVerificationChallenge(params: URLSearchParams): string | null {
  const token = getServerEnv().META_WEBHOOK_VERIFY_TOKEN;
  if (!token) return null;
  if (params.get("hub.mode") !== "subscribe" || params.get("hub.verify_token") !== token) return null;
  return params.get("hub.challenge");
}

export async function processAfterWebhook() {
  try {
    const db = createSupabaseServiceClient();
    await runMessagingWorkers(db, "webhook");
    // Second tick after the AI debounce window (3 s), so a burst of client messages gets one answer.
    await new Promise((r) => setTimeout(r, 3_500));
    await runMessagingWorkers(db, "webhook");
  } catch (e) {
    log.warn({ code: e instanceof Error ? e.message.slice(0, 60) : "UNKNOWN" }, "post-webhook processing failed");
  }
}

/** Worker endpoint auth: `Authorization: Bearer <WORKER_SHARED_SECRET>`. */
export function workerAuthorized(header: string | null): boolean {
  const secret = getServerEnv().WORKER_SHARED_SECRET;
  if (!secret || !header?.startsWith("Bearer ")) return false;
  const a = Buffer.from(header.slice(7));
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function runWorkersOnce() {
  const db = createSupabaseServiceClient();
  const result = await runMessagingWorkers(db, `cron-${process.pid}`);
  const purged = await db.rpc("purge_old_webhook_events");
  return { ...result, purgedWebhookEvents: purged.data ?? 0 };
}
