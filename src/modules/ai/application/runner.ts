import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getServerEnv } from "@/config/server-env";
import type { AiProvider } from "@/integrations/ai";
import { logger } from "@/lib/logger";
import { zonedDateKey } from "@/lib/time";
import { buildAuthorizedClientContext, renderContextForPrompt } from "@/modules/memory";
import type { Database, Tables } from "@/types/database";
import { CANNED } from "../domain/canned";
import { emptyEvidence } from "../domain/guard";
import { preCheckHandoff } from "../domain/handoff";
import type { AutonomyMode } from "../domain/permissions";
import { buildHistory, buildSystemPrompt, detectLocale, type AiProfile } from "../domain/prompt";
import { runTurn, type TurnResult } from "./orchestrator";
import { getAiProvider, providerMaySee } from "./provider";
import type { RunContext } from "./tools";

type Db = SupabaseClient<Database>;
type Version = Tables<"ai_setting_versions">;
const log = logger.child({ module: "ai.runner" });

export function profileFromVersion(v: Version, locale: "pt-BR" | "ja-JP"): AiProfile {
  const pick = (value: unknown) => {
    const o = (value ?? {}) as Record<string, string | undefined>;
    return o[locale] ?? o["pt-BR"] ?? o["ja-JP"] ?? null;
  };
  return {
    assistantName: v.assistant_name,
    tonePreset: v.tone_preset as AiProfile["tonePreset"],
    formalityLevel: v.formality_level as AiProfile["formalityLevel"],
    emojiFrequency: v.emoji_frequency as AiProfile["emojiFrequency"],
    responseLength: v.response_length as AiProfile["responseLength"],
    greeting: pick(v.greeting_message),
    businessDescription: pick(v.business_description),
    autonomyMode: v.autonomy_mode,
  };
}

/** Tokens used this calendar month (UTC), for the per-workspace quota (§8). */
export async function monthlyTokens(db: Db, workspaceId: string, now: Date): Promise<number> {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
  const { data, error } = await db
    .from("usage_events")
    .select("quantity")
    .eq("workspace_id", workspaceId)
    .in("metric", ["ai_input_tokens", "ai_output_tokens"])
    .gte("occurred_at", start)
    .limit(20000);
  if (error) throw new Error(`ai.usage ${error.code}`);
  return data.reduce((n, r) => n + Number(r.quantity), 0);
}

type Finish = {
  status: Database["public"]["Enums"]["ai_run_status"];
  turn?: TurnResult;
  errorCode?: string | null;
  memoryIds?: string[];
  jobOk: boolean;
};

async function finish(db: Db, runId: string, jobId: string | null, started: number, f: Finish) {
  const { error } = await db.rpc("ai_finish_run", {
    p_run_id: runId,
    p_status: f.status,
    p_input_tokens: f.turn?.usage.inputTokens ?? 0,
    p_output_tokens: f.turn?.usage.outputTokens ?? 0,
    p_tool_calls: f.turn?.toolCalls ?? 0,
    p_latency_ms: Date.now() - started,
    p_error_code: (f.errorCode ?? f.turn?.errorCode ?? null) as string,
    p_prompt_hash: (f.turn?.promptHash ?? null) as string,
    p_memory_ids: f.memoryIds ?? [],
    p_job_id: jobId as string,
    p_job_ok: f.jobOk,
  });
  if (error) log.error({ runId, code: error.code }, "ai finish failed");
}

/** Sends (or drafts) the text, then hands off when asked. Returns the final run status. */
async function deliver(
  db: Db,
  runId: string,
  mode: AutonomyMode,
  text: string | null,
  handoff: string | null,
): Promise<Finish["status"]> {
  let status: Finish["status"] = "replied";
  if (text) {
    if (mode === "draft_only") {
      const { data } = await db.rpc("ai_save_draft", { p_run_id: runId, p_body: text });
      status = data ? "drafted" : "dropped";
    } else {
      const { data, error } = await db.rpc("ai_post_reply", { p_run_id: runId, p_body: text });
      if (error) throw new Error(`ai.post ${error.code}`);
      status = data ? "replied" : "dropped";
    }
  }
  if (handoff && status !== "dropped") {
    await db.rpc("ai_handoff", { p_run_id: runId, p_reason: handoff });
    return "handed_off";
  }
  return status;
}

/** One live job: begin run (lock) → checks → turn → deliver → finish. Never throws. */
export async function runLiveJob(db: Db, job: Tables<"ai_turn_jobs">, provider: AiProvider, now = new Date()) {
  const started = Date.now();
  const begin = await db.rpc("ai_begin_run", { p_job_id: job.id, p_provider: provider.name, p_model: provider.model });
  if (begin.error) {
    log.error({ jobId: job.id, code: begin.error.code }, "ai begin failed");
    return { produced: 0 };
  }
  const run = begin.data as Tables<"ai_runs"> | null;
  if (!run?.id || run.status !== "running") return { produced: 0 };

  try {
    const env = getServerEnv();
    const [conv, version] = await Promise.all([
      db
        .from("conversations")
        .select("id, workspace_id, client_id, client_identity_id, channel")
        .eq("id", run.conversation_id!)
        .single(),
      db.from("ai_setting_versions").select("*").eq("id", run.settings_version_id!).single(),
    ]);
    if (conv.error || version.error) throw new Error("ai.context");
    const [ws, client, msgs] = await Promise.all([
      db.from("workspaces").select("id, name, timezone, currency, locale").eq("id", conv.data.workspace_id).single(),
      db.from("clients").select("preferred_locale").eq("id", conv.data.client_id).single(),
      db
        .from("messages")
        .select("direction, author_type, body, content_type")
        .eq("conversation_id", conv.data.id)
        .order("created_at", { ascending: false })
        .limit(20),
    ]);
    if (ws.error || client.error || msgs.error) throw new Error("ai.context");
    const history = [...msgs.data].reverse().filter((m) => m.content_type === "text");
    const lastOutbound = history.findLastIndex((m) => m.direction === "outbound");
    const pendingText = history
      .slice(lastOutbound + 1)
      .filter((m) => m.direction === "inbound")
      .map((m) => m.body ?? "")
      .join("\n");
    const locale = detectLocale(
      (client.data.preferred_locale as "pt-BR" | "ja-JP" | null) ?? null,
      pendingText || null,
      ws.data.locale as "pt-BR" | "ja-JP",
    );
    const mode = version.data.autonomy_mode;
    const rules = version.data.handoff_rules as Record<string, boolean>;
    const handoffNow = async (reason: string, errorCode: string | null) => {
      const status = await deliver(db, run.id, mode, mode === "draft_only" ? null : CANNED.handoff[locale], reason);
      await finish(db, run.id, job.id, started, {
        status: status === "replied" ? "handed_off" : status,
        errorCode,
        jobOk: true,
      });
      return { produced: status === "dropped" || mode === "draft_only" ? 0 : 1 };
    };

    if (!pendingText.trim()) {
      await finish(db, run.id, job.id, started, { status: "skipped", jobOk: true });
      return { produced: 0 };
    }
    // Data scope (approved 2026-12-17): an external provider only sees synthetic data.
    if (!providerMaySee(provider, { playground: false, channel: conv.data.channel })) {
      return handoffNow("ai_data_scope", "AI_DATA_SCOPE");
    }
    // Health/human/complaint: decided before any model call; health text never reaches the provider.
    const pre = preCheckHandoff(pendingText, rules);
    if (pre) return handoffNow(pre, null);
    if ((await monthlyTokens(db, ws.data.id, now)) >= env.AI_MONTHLY_TOKEN_LIMIT) {
      return handoffNow("quota_exceeded", "QUOTA_EXCEEDED");
    }

    const context = await buildAuthorizedClientContext(
      {
        workspaceId: ws.data.id,
        clientId: conv.data.client_id,
        purpose: "reply_generation",
        identityId: conv.data.client_identity_id,
        now,
      },
      db,
    );
    const workspace = {
      id: ws.data.id,
      name: ws.data.name,
      timezone: ws.data.timezone,
      currency: ws.data.currency as "JPY" | "BRL",
      locale: ws.data.locale as "pt-BR" | "ja-JP",
    };
    const ctx: RunContext = {
      db,
      runId: run.id,
      playground: false,
      workspace,
      clientId: conv.data.client_id,
      locale,
      mode,
      permissions: version.data.permissions as Record<string, unknown>,
      gate: {
        clientRequiresManualApproval: context?.operationalFlags.requiresManualApproval ?? false,
        requiresProfessionalHandling: context?.operationalFlags.requiresProfessionalHandling ?? false,
      },
      evidence: emptyEvidence(),
      now,
    };
    const system = buildSystemPrompt({
      profile: profileFromVersion(version.data, locale),
      businessName: ws.data.name,
      locale,
      timezone: ws.data.timezone,
      today: zonedDateKey(now, ws.data.timezone),
      clientContext: context ? renderContextForPrompt(context) : null,
      playground: false,
    });
    const turn = await runTurn({
      provider,
      ctx,
      system,
      history: buildHistory(history.map((m) => ({ direction: m.direction, authorType: m.author_type, body: m.body }))),
      maxToolCalls: env.AI_MAX_TOOL_CALLS_PER_TURN,
      maxOutputTokens: env.AI_MAX_OUTPUT_TOKENS,
    });
    const memoryIds = context?.includedMemoryIds ?? [];

    if (turn.status === "failed") {
      if (turn.errorCode === "RUN_NOT_ACTIVE") {
        await finish(db, run.id, job.id, started, { status: "dropped", turn, memoryIds, jobOk: true });
        return { produced: 0 };
      }
      await finish(db, run.id, job.id, started, { status: "failed", turn, memoryIds, jobOk: !turn.retryable });
      if (!turn.retryable) await db.rpc("ai_handoff", { p_run_id: run.id, p_reason: "ai_failure" });
      return { produced: 0 };
    }
    const text = turn.reply ?? (turn.handoffReason && mode !== "draft_only" ? CANNED.handoff[locale] : null);
    const status = await deliver(db, run.id, mode, text, turn.handoffReason);
    await finish(db, run.id, job.id, started, { status, turn, memoryIds, jobOk: true });
    return { produced: status === "replied" || (status === "handed_off" && mode !== "draft_only") ? 1 : 0 };
  } catch (e) {
    log.error({ runId: run.id, code: e instanceof Error ? e.message.slice(0, 60) : "UNKNOWN" }, "ai run failed");
    await finish(db, run.id, job.id, started, { status: "failed", errorCode: "INTERNAL", jobOk: false });
    return { produced: 0 };
  }
}

/** Worker entry: claims due AI turns and runs them one by one. */
export async function processAiTurnJobs(
  db: Db,
  workerId: string,
  opts: { inline: boolean; provider?: AiProvider; now?: Date } = { inline: false },
): Promise<{ produced: number }> {
  const { data, error } = await db.rpc("claim_ai_turn_jobs", {
    p_worker: workerId,
    p_limit: 5,
    p_ahead_seconds: opts.inline ? 5 : 0,
  });
  if (error) {
    log.error({ code: error.code }, "ai claim failed");
    return { produced: 0 };
  }
  const provider = opts.provider ?? getAiProvider();
  let produced = 0;
  for (const job of data ?? []) produced += (await runLiveJob(db, job, provider, opts.now)).produced;
  return { produced };
}
