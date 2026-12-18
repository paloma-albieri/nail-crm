import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { logger } from "@/lib/logger";
import { evaluateMessagingPolicy } from "@/modules/messaging";
import type { Database, Json } from "@/types/database";
import { chooseChannel, type Candidate } from "../domain/channel";
import type { AutomationKey } from "../domain/rules";
import { renderTemplate, variablesInOrder } from "../domain/render";
import { defaultTemplate, templateValues, type AppLocale } from "../domain/templates";

type Db = SupabaseClient<Database>;
const log = logger.child({ module: "automations" });

/** What `automation_job_context` returns after revalidation (docs/AUTOMATION_ENGINE.md §4). */
type JobContext = {
  jobId: string;
  ruleKey: AutomationKey;
  workspace: { id: string; name: string; locale: AppLocale; timezone: string };
  client: { name: string; locale: AppLocale | null; marketingConsent: boolean };
  appointment: { startAt: string; services: Array<Record<string, string> | string> };
  templates: Partial<
    Record<
      AppLocale,
      { body: string; whatsappTemplateName: string | null; whatsappLanguage: string | null; providerStatus: string }
    >
  >;
  candidates: Candidate[];
};

/**
 * Processes due notification jobs: revalidate in the database, render the text in the client's locale, let the
 * Messaging Policy Engine choose the channel (fallback to another conversation), then queue it on the outbound
 * pipeline (idempotency `notif:{jobId}`). Logs ids and codes only, never message text.
 */
export async function processNotificationJobs(
  db: Db,
  workerId: string,
  opts: { now?: Date; limit?: number } = {},
): Promise<{ produced: number }> {
  const { data: jobs, error } = await db.rpc("claim_notification_jobs", {
    p_worker: workerId,
    p_limit: opts.limit ?? 20,
  });
  if (error) throw new Error(`claim notification jobs failed: ${error.code}`);
  let produced = 0;
  for (const job of jobs ?? []) {
    try {
      produced += await processJob(db, job.id, opts.now ?? new Date());
    } catch (e) {
      const code = e instanceof Error ? e.message.slice(0, 80) : "UNKNOWN";
      await db.rpc("automation_fail_job", { p_job_id: job.id, p_error: code, p_retryable: true });
      log.warn({ jobId: job.id, code }, "notification job failed");
    }
  }
  return { produced };
}

async function processJob(db: Db, jobId: string, now: Date): Promise<number> {
  const { data, error } = await db.rpc("automation_job_context", { p_job_id: jobId });
  if (error) throw new Error(`CONTEXT_${error.code}`);
  if (!data) return 0; // skipped by the database (reason logged there)
  const ctx = data as unknown as JobContext;

  const locale: AppLocale = ctx.client.locale ?? ctx.workspace.locale;
  const override = ctx.templates[locale];
  const body = override?.body ?? defaultTemplate(ctx.ruleKey, locale);
  const values = templateValues({
    locale,
    timezone: ctx.workspace.timezone,
    clientName: ctx.client.name,
    businessName: ctx.workspace.name,
    startAt: new Date(ctx.appointment.startAt),
    services: ctx.appointment.services,
  });
  const text = renderTemplate(body, values);

  const waApproved = Boolean(
    override?.providerStatus === "approved" && override.whatsappTemplateName && override.whatsappLanguage,
  );
  const choice = chooseChannel(evaluateMessagingPolicy, {
    key: ctx.ruleKey,
    candidates: ctx.candidates,
    marketingConsent: ctx.client.marketingConsent,
    whatsappTemplateApproved: waApproved,
    now,
  });
  if (!choice.ok) {
    // WhatsApp outside the window without an approved template is reported as such (setup warning in the UI).
    const reason = choice.reason === "template_required" ? "template_not_approved" : choice.reason;
    await db.rpc("automation_skip_job", {
      p_job_id: jobId,
      p_reason: reason,
      ...(choice.channel ? { p_channel: choice.channel } : {}),
    });
    return 0;
  }

  const template =
    choice.mode === "template" && override?.whatsappTemplateName && override.whatsappLanguage
      ? {
          name: override.whatsappTemplateName,
          language: override.whatsappLanguage,
          params: variablesInOrder(body).map((v) => values[v]),
        }
      : null;
  const queued = await db.rpc("automation_enqueue_message", {
    p_job_id: jobId,
    p_conversation_id: choice.conversationId,
    p_body: text,
    ...(template ? { p_template: template as unknown as Json } : {}),
  });
  if (queued.error) {
    // Re-checked by the database at the last moment (window closed, opt-out, disconnected): skip, never retry blindly.
    if (queued.error.code === "P0001") {
      await db.rpc("automation_skip_job", {
        p_job_id: jobId,
        p_reason: (queued.error.hint || "policy_blocked").toLowerCase(),
        p_channel: choice.channel,
      });
      return 0;
    }
    throw new Error(`ENQUEUE_${queued.error.code}`);
  }
  return queued.data ? 1 : 0;
}
